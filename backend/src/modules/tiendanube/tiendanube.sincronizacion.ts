import {
  RequestContext,
  type FilterQuery,
  type MikroORM,
} from "@mikro-orm/mysql";
import { em, emAparte } from "../../shared/db/orm";
import { diaEnArgentina } from "../../shared/fecha";
import { ApiError } from "../../shared/http/api-error";
import { escaparLike, paginar } from "../../shared/http/paginacion";
import { logger } from "../../shared/logger";
import {
  EstadoPublicacion,
  PublicacionTiendanube,
} from "./publicacion-tiendanube.entity";
import type { SincronizacionTiendanube } from "./sincronizacion-tiendanube.entity";
import { configuracionSincronizacion } from "./tiendanube.configuracion";
import { comprasService } from "./tiendanube.compras";
import { tiendaOnline } from "./tiendanube.cliente";
import { enviosService } from "./tiendanube.envios";
import { ERRORES } from "./tiendanube.errors";
import {
  ESTADOS_SINCRONIZADOS,
  marcarDesvinculada,
  publicacionService,
  variantesEsperadas,
} from "./tiendanube.publicacion";
import type {
  ConfiguracionSincronizacionDto,
  EnvioDto,
  PublicacionPaginaDto,
} from "./tiendanube.schemas";
import { tiendanubeService } from "./tiendanube.service";

/** Intervalo con el que el sincronizador revisa si hay envíos que hacer. */
const INTERVALO_MS = 30 * 1000;

/** Resultado de la verificación de la tienda, guardado como JSON. */
export interface ResultadoVerificacion {
  fecha: string;
  /** Productos que ya no existen en Tiendanube: quedaron desvinculados. */
  desvinculados: { productoId: number; nombre: string }[];
  /** Productos cuyo precio o stock en Tiendanube no coincidía: se enviaron de nuevo. */
  corregidos: { productoId: number; nombre: string }[];
  /** Productos de la tienda sin vínculo con el sistema. */
  sinVinculo: { idExterno: string; nombre: string; sku: string | null }[];
}

/** Cantidad de productos de la integración en cada estado. */
export interface ConteosPublicaciones {
  todos: number;
  sinEnviar: number;
  publicados: number;
  pendientes: number;
  conError: number;
  ocultos: number;
  desvinculados: number;
}

/** Hora y minutos de un instante en Argentina, como `14:05`. */
function horaEnArgentina(instante: Date): string {
  return new Date(instante.getTime() - 3 * 60 * 60 * 1000)
    .toISOString()
    .slice(11, 16);
}

/** Publicaciones que reciben los cambios automáticos: las que ya existen en Tiendanube. */
const SINCRONIZADAS: FilterQuery<PublicacionTiendanube> = {
  estado: { $in: ESTADOS_SINCRONIZADOS },
  idExterno: { $ne: null },
};

/** Si corresponde una sincronización automática: está activa y pasó la frecuencia desde la última. */
function tocaSincronizacion(
  configuracion: SincronizacionTiendanube,
  ahora: Date,
): boolean {
  if (!configuracion.automatica || !configuracion.frecuenciaMinutos)
    return false;
  const ultima = configuracion.ultimaAutomatica?.getTime() ?? 0;
  return (
    ahora.getTime() - ultima >=
    configuracion.frecuenciaMinutos * 60 * 1000 - 1000
  );
}

/** Si corresponde la actualización diaria: tiene hora, ya pasó y no se hizo hoy. */
function tocaActualizacionDiaria(
  configuracion: SincronizacionTiendanube,
  ahora: Date,
): boolean {
  return (
    !!configuracion.horaDiaria &&
    configuracion.ultimaActualizacionDiaria !== diaEnArgentina(ahora) &&
    horaEnArgentina(ahora) >= configuracion.horaDiaria
  );
}

/**
 * Importa las compras, si la importación está activa, antes de enviar o comparar el stock: lo que se publica ya descuenta
 * lo vendido en la tienda. Una falla se registra y no detiene la sincronización.
 */
async function importarComprasAntes(): Promise<void> {
  await comprasService
    .importar({ manual: false })
    .catch((error: unknown) =>
      logger.warn(
        { err: error },
        "No se pudieron importar las compras de la tienda online",
      ),
    );
}

let ejecutando: Promise<void> | null = null;
let temporizador: NodeJS.Timeout | null = null;

export const sincronizacionService = {
  configuracion: configuracionSincronizacion,

  /**
   * Guarda la configuración (decisiones de implementación, `PUBLICACION_TIENDANUBE`). La sincronización automática exige
   * la frecuencia. Cambiar el stock de seguridad deja pendientes todos los productos publicados.
   */
  async guardar(
    dto: ConfiguracionSincronizacionDto,
  ): Promise<SincronizacionTiendanube> {
    if (dto.automatica && dto.frecuenciaMinutos === null) {
      throw new ApiError(ERRORES.FRECUENCIA_REQUERIDA, {
        campo: "frecuenciaMinutos",
      });
    }
    const configuracion = await configuracionSincronizacion();
    const importarCompras = dto.importarCompras ?? configuracion.importarCompras;
    const importarDesde =
      dto.importarDesde === undefined
        ? (configuracion.importarDesde ?? null)
        : dto.importarDesde;
    // Las compras se importan desde un día: sin él, no se sabe cuáles corresponden
    if (importarCompras && !importarDesde) {
      throw new ApiError(ERRORES.IMPORTAR_DESDE_REQUERIDO, {
        campo: "importarDesde",
      });
    }
    // Otro día de inicio obliga a leer de nuevo las compras desde ese día
    if (importarDesde !== (configuracion.importarDesde ?? null))
      configuracion.cursorCompras = null;
    configuracion.importarCompras = importarCompras;
    configuracion.importarDesde = importarDesde;
    const cambiaStock =
      (configuracion.stockSeguridad ?? 0) !== (dto.stockSeguridad ?? 0);
    configuracion.automatica = dto.automatica;
    configuracion.frecuenciaMinutos = dto.frecuenciaMinutos;
    configuracion.stockSeguridad = dto.stockSeguridad;
    configuracion.horaDiaria = dto.horaDiaria;
    await em().flush();
    if (cambiaStock) await this.marcarPendientes(SINCRONIZADAS);
    return configuracion;
  },

  /** Marca como pendientes de envío las publicaciones indicadas. */
  async marcarPendientes(
    donde: FilterQuery<PublicacionTiendanube>,
    solicitado = false,
  ): Promise<number> {
    return em().nativeUpdate(PublicacionTiendanube, donde, {
      cambioPendiente: new Date(),
      ...(solicitado ? { envioSolicitado: true, proximoIntento: null } : {}),
    });
  },

  /** Cantidad de productos de la integración en cada estado. */
  async conteos(): Promise<ConteosPublicaciones> {
    const contar = (donde: FilterQuery<PublicacionTiendanube>) =>
      em().count(PublicacionTiendanube, donde);
    const [
      todos,
      sinEnviar,
      publicados,
      pendientes,
      conError,
      ocultos,
      desvinculados,
    ] = await Promise.all([
      contar({}),
      contar({ estado: EstadoPublicacion.SIN_ENVIAR }),
      contar({ estado: EstadoPublicacion.PUBLICADO }),
      contar({
        cambioPendiente: { $ne: null },
        estado: { $ne: EstadoPublicacion.SIN_ENVIAR },
      }),
      contar({ estado: EstadoPublicacion.ERROR }),
      contar({ estado: EstadoPublicacion.OCULTO }),
      contar({ estado: EstadoPublicacion.DESVINCULADO }),
    ]);
    return {
      todos,
      sinEnviar,
      publicados,
      pendientes,
      conError,
      ocultos,
      desvinculados,
    };
  },

  /** Envío solicitado en curso: cuántos productos tiene y cuántos faltan; `null` si no hay ninguno. */
  async envioEnCurso(
    configuracion: SincronizacionTiendanube,
  ): Promise<{ total: number; restantes: number } | null> {
    const restantes = await em().count(PublicacionTiendanube, {
      envioSolicitado: true,
    });
    if (restantes === 0) return null;
    return { total: Math.max(configuracion.loteTotal, restantes), restantes };
  },

  /** Próxima sincronización automática, si está activa. */
  proximaEjecucion(configuracion: SincronizacionTiendanube): Date | null {
    if (!configuracion.automatica || !configuracion.frecuenciaMinutos)
      return null;
    const ultima = configuracion.ultimaAutomatica?.getTime() ?? 0;
    return new Date(
      Math.max(
        Date.now(),
        ultima + configuracion.frecuenciaMinutos * 60 * 1000,
      ),
    );
  },

  /** Productos agregados a la integración, con su producto, su categoría, sus variantes con stock y fotos, y sus precios. */
  listar(query: PublicacionPaginaDto) {
    const condiciones: FilterQuery<PublicacionTiendanube>[] = [];
    if (query.estado === "PENDIENTE") {
      condiciones.push({
        cambioPendiente: { $ne: null },
        estado: { $ne: EstadoPublicacion.SIN_ENVIAR },
      });
    } else if (query.estado) {
      condiciones.push({ estado: query.estado as EstadoPublicacion });
    }
    if (query.q) {
      const patron = `%${escaparLike(query.q)}%`;
      condiciones.push({
        $or: [
          { producto: { nombre: { $like: patron } } },
          { producto: { codigoInterno: { $like: patron } } },
          { producto: { variantes: { codigoSku: { $like: patron } } } },
        ],
      });
    }
    if (query.categoriaId)
      condiciones.push({ producto: { categoria: query.categoriaId } });
    return paginar(
      em(),
      PublicacionTiendanube,
      { ...query, q: undefined },
      {
        where: condiciones.length > 0 ? { $and: condiciones } : {},
        populate: [
          "producto",
          "producto.categoria",
          "producto.categoria.padre",
          "producto.variantes",
          "producto.variantes.stock",
          "producto.variantes.fotos",
          "producto.precios",
        ],
        ordenes: {
          producto: (direccion) => ({ producto: { nombre: direccion } }),
        },
      },
    );
  },

  /**
   * Solicita el envío de los productos indicados, o de todos los agregados, desde Integraciones: se realiza en segundo
   * plano, sin esperar la frecuencia. Es también la primera publicación de un producto «Sin enviar».
   */
  async solicitarEnvio(dto: EnvioDto): Promise<number> {
    const donde: FilterQuery<PublicacionTiendanube> =
      dto.productoIds === undefined
        ? {}
        : { producto: { $in: dto.productoIds } };
    const solicitados = await this.marcarPendientes(donde, true);
    const configuracion = await configuracionSincronizacion();
    configuracion.loteTotal = await em().count(PublicacionTiendanube, {
      envioSolicitado: true,
    });
    await em().flush();
    despertar();
    return solicitados;
  },

  /**
   * Verifica la tienda (decisiones de implementación, `PUBLICACION_TIENDANUBE`): la publicación cuyo producto ya no existe
   * en Tiendanube queda desvinculada; la que tiene un precio o un stock distinto del que corresponde se envía de nuevo,
   * porque manda el sistema; y se informan los productos de la tienda sin vínculo.
   */
  async verificar(): Promise<ResultadoVerificacion> {
    const { acceso } = await tiendanubeService.acceso();
    await importarComprasAntes();
    const enTienda = await tiendaOnline.listarProductos(acceso);
    const porId = new Map(enTienda.map((producto) => [producto.id, producto]));
    const publicaciones = await em().find(
      PublicacionTiendanube,
      {
        idExterno: { $ne: null },
        estado: {
          $nin: [EstadoPublicacion.DESVINCULADO, EstadoPublicacion.SIN_ENVIAR],
        },
      },
      { populate: ["producto"], orderBy: { id: "asc" } },
    );
    const resultado: ResultadoVerificacion = {
      fecha: new Date().toISOString(),
      desvinculados: [],
      corregidos: [],
      sinVinculo: [],
    };
    const vinculados = new Set<string>();
    for (const publicacion of publicaciones) {
      const idExterno = publicacion.idExterno as string;
      vinculados.add(idExterno);
      const producto = porId.get(idExterno);
      const fila = {
        productoId: publicacion.producto.id,
        nombre: publicacion.producto.nombre,
      };
      if (!producto) {
        if (publicacion.estado === EstadoPublicacion.PUBLICANDO) continue;
        await marcarDesvinculada(publicacion);
        resultado.desvinculados.push(fila);
        continue;
      }
      if (publicacion.estado !== EstadoPublicacion.PUBLICADO) continue;
      const esperadas = await variantesEsperadas(publicacion);
      const difiere = producto.variantes.some((variante) => {
        const esperada = esperadas.get(variante.id);
        return (
          esperada !== undefined &&
          (esperada.precio !== variante.precio ||
            esperada.precioPromocional !== variante.precioPromocional ||
            esperada.stock !== variante.stock)
        );
      });
      if (difiere) {
        // La huella se descarta para que el próximo envío no se omita por no haber cambios en el sistema
        publicacion.huella = null;
        publicacion.cambioPendiente = new Date();
        publicacion.envioSolicitado = true;
        await em().flush();
        resultado.corregidos.push(fila);
      }
    }
    for (const producto of enTienda) {
      if (vinculados.has(producto.id)) continue;
      resultado.sinVinculo.push({
        idExterno: producto.id,
        nombre: producto.nombre,
        sku: producto.variantes.find((variante) => variante.sku)?.sku ?? null,
      });
    }
    const configuracion = await configuracionSincronizacion();
    configuracion.ultimaVerificacion = new Date(resultado.fecha);
    configuracion.resultadoVerificacion = JSON.stringify(resultado);
    if (resultado.corregidos.length > 0) {
      configuracion.loteTotal = await em().count(PublicacionTiendanube, {
        envioSolicitado: true,
      });
    }
    await em().flush();
    if (resultado.corregidos.length > 0) despertar();
    return resultado;
  },

  /** Último resultado de la verificación, o `null` si nunca se verificó la tienda. */
  ultimaVerificacion(
    configuracion: SincronizacionTiendanube,
  ): ResultadoVerificacion | null {
    return configuracion.resultadoVerificacion
      ? (JSON.parse(
          configuracion.resultadoVerificacion,
        ) as ResultadoVerificacion)
      : null;
  },

  /**
   * Un ciclo de la sincronización. Con la frecuencia cumplida importa las compras y envía los productos pendientes, de a
   * uno y con un EntityManager propio; sin ella, solo atiende los envíos solicitados y la actualización diaria, que
   * también importan antes las compras. Sin tienda vinculada, no hace nada. Nunca hay dos ciclos a la vez.
   */
  ciclo(): Promise<void> {
    ejecutando ??= ejecutarCiclo().finally(() => {
      ejecutando = null;
    });
    return ejecutando;
  },
};

async function ejecutarCiclo(): Promise<void> {
  if (!(await tiendanubeService.conexion())) return;
  // Los avisos de entrega se informan en cada revisión, con la sincronización automática activa o no
  await enviosService
    .informarPendientes()
    .catch((error: unknown) =>
      logger.warn(
        { err: error },
        "No se pudieron informar a Tiendanube los avisos de entrega",
      ),
    );
  const ahora = new Date();
  const configuracion = await configuracionSincronizacion();

  const automatica = tocaSincronizacion(configuracion, ahora);
  const diaria = tocaActualizacionDiaria(configuracion, ahora);
  const listaParaEnviar: FilterQuery<PublicacionTiendanube>[] = [
    { cambioPendiente: { $ne: null } },
    { $or: [{ proximoIntento: null }, { proximoIntento: { $lte: ahora } }] },
  ];
  const solicitados = await em().count(PublicacionTiendanube, {
    $and: [...listaParaEnviar, { envioSolicitado: true }],
  });
  // La verificación de la actualización diaria también las importa
  if (automatica || (solicitados > 0 && !diaria)) await importarComprasAntes();

  if (diaria) {
    // Rigen los precios programados y los descuentos del día; la huella evita reenviar lo que no cambió
    configuracion.ultimaActualizacionDiaria = diaEnArgentina(ahora);
    await em().flush();
    await sincronizacionService.marcarPendientes(SINCRONIZADAS, true);
    await sincronizacionService
      .verificar()
      .catch((error: unknown) =>
        logger.warn({ err: error }, "No se pudo verificar la tienda online"),
      );
  }

  const condiciones: FilterQuery<PublicacionTiendanube>[] = [
    ...listaParaEnviar,
    automatica
      ? { $or: [{ envioSolicitado: true }, SINCRONIZADAS] }
      : { envioSolicitado: true },
  ];
  const pendientes = await em().find(
    PublicacionTiendanube,
    { $and: condiciones },
    { fields: ["id", "producto"], orderBy: { cambioPendiente: "asc" } },
  );
  for (const pendiente of pendientes) {
    const productoId = pendiente.producto.id;
    await RequestContext.create(emAparte(), () =>
      publicacionService.publicar(productoId),
    ).catch((error: unknown) =>
      logger.warn(
        { err: error, productoId },
        "No se pudo enviar el producto a Tiendanube",
      ),
    );
  }
  if (automatica || pendientes.length > 0) {
    configuracion.ultimaEjecucion = new Date();
    // La frecuencia se cuenta desde el inicio del ciclo; un envío solicitado no posterga la sincronización automática
    if (automatica) configuracion.ultimaAutomatica = ahora;
    if (
      (await em().count(PublicacionTiendanube, { envioSolicitado: true })) === 0
    )
      configuracion.loteTotal = 0;
    await em().flush();
  }
}

let ormDelSincronizador: MikroORM | null = null;

/** Ejecuta un ciclo en segundo plano, fuera de la solicitud que lo pidió. */
function despertar(): void {
  if (!ormDelSincronizador) return;
  const orm = ormDelSincronizador;
  setImmediate(() => {
    RequestContext.create(orm.em.fork(), () =>
      sincronizacionService.ciclo(),
    ).catch((error: unknown) =>
      logger.error({ err: error }, "Falló la sincronización con Tiendanube"),
    );
  });
}

/**
 * Arranca el sincronizador: revisa cada 30 segundos si hay envíos que hacer. Lo llama `index.ts` al iniciar el servidor;
 * los tests ejecutan los ciclos con `sincronizacionService.ciclo()`.
 */
export function iniciarSincronizador(orm: MikroORM): void {
  ormDelSincronizador = orm;
  enviosService.alRegistrarAvisos(despertar);
  temporizador ??= setInterval(despertar, INTERVALO_MS);
  temporizador.unref();
  despertar();
}
