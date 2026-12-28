import { descuentosVigentes } from "../../shared/db/descuentos";
import { em } from "../../shared/db/orm";
import { logger } from "../../shared/logger";
import { ApiError, ERRORES_GENERALES } from "../../shared/http/api-error";
import { archivosService } from "../archivos/archivos.service";
import { Categoria } from "../categorias/categoria.entity";
import { DatosFiscales } from "../datos-fiscales/datos-fiscales.entity";
import { Producto, TipoProducto } from "../productos/producto.entity";
import type { VarianteFoto } from "../productos/variante-foto.entity";
import {
  CategoriaTiendanube,
  EstadoPublicacion,
  FotoTiendanube,
  PublicacionTiendanube,
  VarianteTiendanube,
} from "./publicacion-tiendanube.entity";
import {
  TiendanubeNoDisponible,
  TiendanubeRechazo,
  type AccesoTienda,
  type ActualizacionVariante,
  type CategoriaTienda,
} from "./tiendanube";
import { categoriaExistenteEnTienda } from "./tiendanube.categorias";
import {
  armarPublicacion,
  avisosDeEnvio,
  precioVigente,
  variantesPublicables,
  type PublicacionArmada,
} from "./tiendanube.armado";
import { configuracionSincronizacion } from "./tiendanube.configuracion";
import { tiendaOnline } from "./tiendanube.cliente";
import { ERRORES } from "./tiendanube.errors";
import { errorDeTiendanube, tiendanubeService } from "./tiendanube.service";

/** Tiempo tras el cual una publicación que quedó en curso se considera interrumpida y se puede reintentar. */
const PUBLICACION_INTERRUMPIDA_MS = 2 * 60 * 1000;

const EXTENSIONES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

interface Contexto {
  acceso: AccesoTienda;
  ubicacionId: string | null;
  publicacion: PublicacionTiendanube;
}

async function productoCompleto(id: number): Promise<Producto> {
  return em().findOneOrFail(Producto, id, {
    populate: [
      "variantes",
      "variantes.fotos",
      "variantes.stock",
      "precios",
      "categoria",
    ],
  });
}

/** Categorías desde la raíz hasta la del producto. */
async function ramaDeCategorias(categoria: Categoria): Promise<Categoria[]> {
  const rama: Categoria[] = [];
  let actual: Categoria | null | undefined = categoria;
  while (actual) {
    await em().populate(actual, ["padre"]);
    rama.unshift(actual);
    actual = actual.padre;
  }
  return rama;
}

/**
 * Identificador en Tiendanube de la categoría del producto. La rama que falte se crea de la raíz a la hoja, y cada
 * categoría creada se registra en el acto, para no repetirla si la publicación se interrumpe.
 */
async function categoriaEnTienda(
  acceso: AccesoTienda,
  categoria: Categoria,
): Promise<string> {
  let padreId: string | null = null;
  const enTienda: { lista?: CategoriaTienda[] } = {};
  for (const nivel of await ramaDeCategorias(categoria)) {
    const vinculo: CategoriaTiendanube | null = await em().findOne(
      CategoriaTiendanube,
      { categoria: nivel },
    );
    if (vinculo) {
      padreId = vinculo.idExterno;
      continue;
    }
    // Una categoría con el mismo nombre que ya existe en la tienda se vincula en lugar de crear otra igual
    const idExterno: string =
      (await categoriaExistenteEnTienda(
        acceso,
        nivel.nombre,
        padreId,
        enTienda,
      )) ?? (await tiendaOnline.crearCategoria(acceso, nivel.nombre, padreId));
    em().create(CategoriaTiendanube, { categoria: nivel, idExterno });
    await em().flush();
    padreId = idExterno;
  }
  return padreId as string;
}

/** Identificador en Tiendanube de la categoría del producto si ya está registrada, sin comunicarse con la tienda. */
async function categoriaRegistrada(producto: Producto): Promise<string | null> {
  return (
    (await em().findOne(CategoriaTiendanube, { categoria: producto.categoria }))
      ?.idExterno ?? null
  );
}

/**
 * Arma lo que se publica (decisiones de implementación, `PUBLICACION_TIENDANUBE`): el precio propio de la tienda o, si no
 * tiene, el de venta vigente; el descuento vigente de cada variante para una unidad, y el stock disponible menos el
 * stock de seguridad.
 */
async function armar(
  producto: Producto,
  categoriaId: string | null,
  publicacion: PublicacionTiendanube | null,
): Promise<PublicacionArmada> {
  const precio = publicacion?.precioTienda ?? precioVigente(producto);
  if (precio === null || precio <= 0) throw new ApiError(ERRORES.SIN_PRECIO);
  const fiscales = await em().findOne(DatosFiscales, { id: { $gt: 0 } });
  const configuracion = await configuracionSincronizacion();
  const variantes = variantesPublicables(producto);
  const vigentes = await descuentosVigentes(
    variantes.map((variante) => ({
      varianteId: variante.id,
      cantidad: 1,
      precioUnitario: precio,
    })),
  );
  const descuentos = new Map<number, number>();
  variantes.forEach((variante, indice) => {
    const vigente = vigentes[indice];
    if (vigente) descuentos.set(variante.id, vigente.porcentaje);
  });
  return armarPublicacion(producto, {
    precio,
    descuentos,
    stockSeguridad: configuracion.stockSeguridad ?? 0,
    preciosIncluyenIva: fiscales?.preciosIncluyenIva ?? true,
    alicuotaIvaGeneral: Number(fiscales?.alicuotaIvaGeneral ?? 21),
    categoriaId,
  });
}

async function subirFoto(
  contexto: Contexto,
  foto: VarianteFoto,
  posicion: number,
): Promise<void> {
  const archivo = await archivosService.obtener(foto.clave);
  if (!archivo) return;
  const idExterno = await tiendaOnline.subirImagen(
    contexto.acceso,
    contexto.publicacion.idExterno as string,
    {
      nombreArchivo: `foto-${foto.id}.${EXTENSIONES[archivo.tipo] ?? "jpg"}`,
      contenido: archivo.contenido,
      posicion,
    },
  );
  em().create(FotoTiendanube, {
    publicacion: contexto.publicacion,
    foto,
    idExterno,
    posicion,
  });
  await em().flush();
}

/** Actualiza todas las variantes vinculadas, con la foto con la que se muestra cada una. */
async function actualizarVariantes(
  contexto: Contexto,
  armada: PublicacionArmada,
): Promise<void> {
  const vinculos = await em().find(
    VarianteTiendanube,
    { publicacion: contexto.publicacion },
    { populate: ["variante"] },
  );
  const fotos = await em().find(
    FotoTiendanube,
    { publicacion: contexto.publicacion },
    { populate: ["foto"] },
  );
  const imagenDeFoto = new Map(
    fotos.filter((f) => f.foto).map((f) => [f.foto!.id, f.idExterno]),
  );
  const cambios: ActualizacionVariante[] = [];
  for (const { variante, datos } of armada.variantes) {
    const vinculo = vinculos.find((v) => v.variante?.id === variante.id);
    if (!vinculo) continue;
    const foto = armada.fotoDeVariante.get(variante.id);
    cambios.push({
      ...datos,
      id: vinculo.idExterno,
      imagenId: foto ? (imagenDeFoto.get(foto.id) ?? null) : null,
    });
  }
  await tiendaOnline.actualizarVariantes(
    contexto.acceso,
    contexto.publicacion.idExterno as string,
    cambios,
    contexto.ubicacionId,
  );
}

/**
 * Alta del producto en Tiendanube. Si una publicación anterior se interrumpió después del alta, recupera el producto
 * por el SKU; si la tienda ya tiene un producto con alguno de esos SKU por otro motivo, rechaza la publicación.
 */
async function crear(
  contexto: Contexto,
  armada: PublicacionArmada,
  interrumpida: boolean,
): Promise<void> {
  for (const { datos } of armada.variantes) {
    const existente = await tiendaOnline.buscarPorSku(
      contexto.acceso,
      datos.sku,
    );
    if (!existente) continue;
    if (!interrumpida)
      throw new ApiError(ERRORES.SKU_EXISTENTE, { detalle: datos.sku });
    contexto.publicacion.idExterno = existente;
    const enTienda = await tiendaOnline.listarVariantes(
      contexto.acceso,
      existente,
    );
    for (const { variante, datos: datosVariante } of armada.variantes) {
      const registrada = enTienda.find((v) => v.sku === datosVariante.sku);
      if (registrada) {
        em().create(VarianteTiendanube, {
          publicacion: contexto.publicacion,
          variante,
          idExterno: registrada.id,
        });
      }
    }
    await em().flush();
    await actualizar(contexto, armada);
    return;
  }

  const creado = await tiendaOnline.crearProducto(
    contexto.acceso,
    { ...armada.datos, variantes: armada.variantes.map((v) => v.datos) },
    contexto.ubicacionId,
  );
  contexto.publicacion.idExterno = creado.id;
  contexto.publicacion.url = creado.url;
  for (const { variante, datos } of armada.variantes) {
    const registrada = creado.variantes.find((v) => v.sku === datos.sku);
    if (registrada)
      em().create(VarianteTiendanube, {
        publicacion: contexto.publicacion,
        variante,
        idExterno: registrada.id,
      });
  }
  await em().flush();

  for (const [indice, foto] of armada.fotos.entries())
    await subirFoto(contexto, foto, indice + 1);
  await actualizarVariantes(contexto, armada);
}

/**
 * Actualiza una publicación existente: reconcilia las variantes con las de Tiendanube (elimina las duplicadas y las que
 * ya no se publican, y crea las nuevas, sin dejar el producto sin variantes), actualiza los datos generales y las fotos,
 * y por último el precio, el stock y los datos de cada variante.
 */
async function actualizar(
  contexto: Contexto,
  armada: PublicacionArmada,
): Promise<void> {
  const { acceso, publicacion, ubicacionId } = contexto;
  const productoId = publicacion.idExterno as string;

  await tiendaOnline.actualizarProducto(acceso, productoId, armada.datos);

  const enTienda = await tiendaOnline.listarVariantes(acceso, productoId);
  const vinculos = await em().find(
    VarianteTiendanube,
    { publicacion },
    { populate: ["variante"] },
  );
  const publicables = new Set(armada.variantes.map((v) => v.variante.id));
  let restantes = enTienda.length;

  // Vínculos de variantes que ya no se publican o que ya no existen en Tiendanube
  for (const vinculo of vinculos) {
    const existe = enTienda.some((v) => v.id === vinculo.idExterno);
    if (existe && vinculo.variante && publicables.has(vinculo.variante.id))
      continue;
    if (existe && restantes > 1) {
      await tiendaOnline.eliminarVariante(
        acceso,
        productoId,
        vinculo.idExterno,
      );
      restantes--;
    }
    em().remove(vinculo);
  }
  await em().flush();

  // Variantes nuevas en el sistema
  const vigentes = await em().find(
    VarianteTiendanube,
    { publicacion },
    { populate: ["variante"] },
  );
  for (const { variante, datos } of armada.variantes) {
    if (vigentes.some((v) => v.variante?.id === variante.id)) continue;
    const creada = await tiendaOnline.crearVariante(
      acceso,
      productoId,
      datos,
      ubicacionId,
    );
    em().create(VarianteTiendanube, {
      publicacion,
      variante,
      idExterno: creada.id,
    });
    await em().flush();
    restantes++;
  }

  // Variantes de Tiendanube sin vínculo: las que duplica el editor de Tiendanube o las que quedaron de otro intento
  const vinculadas = new Set(
    (await em().find(VarianteTiendanube, { publicacion })).map(
      (v) => v.idExterno,
    ),
  );
  for (const variante of enTienda) {
    if (vinculadas.has(variante.id) || restantes <= 1) continue;
    await tiendaOnline.eliminarVariante(acceso, productoId, variante.id);
    restantes--;
  }

  // Fotos quitadas en el sistema y fotos nuevas
  const fotos = await em().find(
    FotoTiendanube,
    { publicacion },
    { populate: ["foto"] },
  );
  const vigentesDeFoto = new Set(armada.fotos.map((foto) => foto.id));
  for (const foto of fotos) {
    if (foto.foto && vigentesDeFoto.has(foto.foto.id)) continue;
    try {
      await tiendaOnline.eliminarImagen(acceso, productoId, foto.idExterno);
    } catch (error) {
      if (!(error instanceof TiendanubeRechazo && error.status === 404))
        throw error;
    }
    em().remove(foto);
    await em().flush();
  }
  const subidas = new Set(fotos.filter((f) => f.foto).map((f) => f.foto!.id));
  for (const [indice, foto] of armada.fotos.entries()) {
    if (!subidas.has(foto.id)) await subirFoto(contexto, foto, indice + 1);
  }

  await actualizarVariantes(contexto, armada);
}

/** Texto del error para guardarlo en la publicación: el mensaje y, si lo hay, el motivo que informó Tiendanube. */
function mensajeDeError(error: unknown): string {
  return error instanceof ApiError
    ? [error.message, error.detalle].filter(Boolean).join(" ")
    : "Error interno.";
}

/** El producto ya no existe en Tiendanube: se quitan sus vínculos y se ofrece publicarlo de nuevo. */
async function desvincular(publicacion: PublicacionTiendanube): Promise<void> {
  await em().nativeDelete(VarianteTiendanube, { publicacion });
  await em().nativeDelete(FotoTiendanube, { publicacion });
  publicacion.estado = EstadoPublicacion.DESVINCULADO;
  publicacion.ultimoError = null;
  publicacion.huella = null;
  publicacion.huellaCatalogo = null;
}

/** Si el error es la inexistencia del producto en Tiendanube. */
function productoInexistente(error: unknown): boolean {
  return error instanceof TiendanubeRechazo && error.status === 404;
}

/** Espera antes de reintentar un envío sin respuesta de Tiendanube: 1, 2, 4… minutos, hasta una hora. */
function esperaDeReintento(intentos: number): number {
  return Math.min(60, 2 ** Math.max(0, intentos - 1)) * 60 * 1000;
}

/**
 * Da por enviado el cambio pendiente que existía al empezar (`marca`). Si llegó otro durante el envío, la publicación
 * sigue pendiente y se envía en el próximo ciclo.
 */
async function cerrarPendiente(
  publicacion: PublicacionTiendanube,
  marca: Date | null,
): Promise<void> {
  await em().flush();
  await em().nativeUpdate(
    PublicacionTiendanube,
    { id: publicacion.id, cambioPendiente: marca },
    {
      cambioPendiente: null,
      envioSolicitado: false,
      intentos: 0,
      proximoIntento: null,
    },
  );
  await em().refresh(publicacion);
}

/** Registra un rechazo: la publicación queda con error hasta el próximo cambio o envío solicitado. */
async function registrarRechazo(
  publicacion: PublicacionTiendanube,
  error: unknown,
  marca: Date | null,
): Promise<void> {
  publicacion.estado = EstadoPublicacion.ERROR;
  publicacion.ultimoError = mensajeDeError(error);
  publicacion.huella = null;
  publicacion.huellaCatalogo = null;
  await cerrarPendiente(publicacion, marca);
}

/** Registra la falta de respuesta: el envío sigue pendiente y se reintenta con una espera creciente. */
async function registrarFaltaDeRespuesta(
  publicacion: PublicacionTiendanube,
  error: unknown,
): Promise<void> {
  publicacion.estado = EstadoPublicacion.ERROR;
  publicacion.ultimoError = mensajeDeError(error);
  publicacion.huella = null;
  publicacion.huellaCatalogo = null;
  publicacion.intentos += 1;
  publicacion.proximoIntento = new Date(
    Date.now() + esperaDeReintento(publicacion.intentos),
  );
  publicacion.cambioPendiente ??= new Date();
  await em().flush();
}

/** Publicación de un producto que se oculta: su identificador en Tiendanube se conserva aunque el producto se elimine. */
export interface PublicacionAOcultar {
  productoId: number;
  idExterno: string;
}

/** Resultado de agregar productos a la integración. */
export interface ResultadoAgregar {
  agregados: number;
  /** Productos que ya estaban agregados. */
  existentes: number;
  omitidos: { productoId: number; nombre: string; motivo: string }[];
}

/** Estados de las publicaciones que reciben los cambios de sus productos: las que ya existen en Tiendanube. */
export const ESTADOS_SINCRONIZADOS = [
  EstadoPublicacion.PUBLICADO,
  EstadoPublicacion.ERROR,
];

export const publicacionService = {
  /**
   * Agrega productos a la integración sin enviarlos (decisiones de implementación, `PUBLICACION_TIENDANUBE`): cada uno
   * queda «Sin enviar» hasta que se envía desde Integraciones. Un servicio no se agrega. Uno que se había desvinculado
   * vuelve a quedar sin enviar.
   */
  async agregar(productoIds: number[]): Promise<ResultadoAgregar> {
    const productos = await em().find(
      Producto,
      { id: { $in: productoIds } },
      { orderBy: { id: "asc" } },
    );
    if (productos.length !== new Set(productoIds).size)
      throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
    const resultado: ResultadoAgregar = {
      agregados: 0,
      existentes: 0,
      omitidos: [],
    };
    for (const producto of productos) {
      if (producto.tipo === TipoProducto.SERVICIO) {
        resultado.omitidos.push({
          productoId: producto.id,
          nombre: producto.nombre,
          motivo: ERRORES.PRODUCTO_SERVICIO.mensaje,
        });
        continue;
      }
      const publicacion = await this.obtener(producto.id);
      if (
        publicacion &&
        publicacion.estado !== EstadoPublicacion.DESVINCULADO
      ) {
        resultado.existentes++;
        continue;
      }
      if (publicacion) {
        publicacion.estado = EstadoPublicacion.SIN_ENVIAR;
        publicacion.idExterno = null;
        publicacion.url = null;
        publicacion.fechaSincronizacion = null;
      } else {
        em().create(PublicacionTiendanube, {
          producto,
          estado: EstadoPublicacion.SIN_ENVIAR,
        });
      }
      resultado.agregados++;
    }
    await em().flush();
    return resultado;
  },

  /**
   * Quita el producto de la integración. Si está en Tiendanube, lo elimina de la tienda; si ya no existía allí, solo se
   * quita. Si Tiendanube no lo elimina, el producto sigue agregado.
   */
  async quitar(productoId: number): Promise<void> {
    const publicacion = await this.obtener(productoId);
    if (!publicacion) throw new ApiError(ERRORES.NO_AGREGADO);
    if (
      publicacion.idExterno &&
      publicacion.estado !== EstadoPublicacion.DESVINCULADO
    ) {
      const { acceso } = await tiendanubeService.acceso();
      try {
        await tiendaOnline.eliminarProducto(acceso, publicacion.idExterno);
      } catch (error) {
        if (!productoInexistente(error)) throw errorDeTiendanube(error);
      }
    }
    em().remove(publicacion);
    await em().flush();
  },

  /**
   * Precio propio del producto en la tienda (`null`: el de venta vigente). No modifica el precio de venta ni su
   * historial; si el producto está en Tiendanube, queda pendiente de envío.
   */
  async guardarPrecio(
    productoId: number,
    precio: number | null,
  ): Promise<PublicacionTiendanube> {
    const publicacion = await this.obtener(productoId);
    if (!publicacion) throw new ApiError(ERRORES.NO_AGREGADO);
    if (publicacion.precioTienda === precio) return publicacion;
    publicacion.precioTienda = precio;
    if (
      publicacion.idExterno &&
      ESTADOS_SINCRONIZADOS.includes(publicacion.estado)
    ) {
      publicacion.cambioPendiente = new Date();
    }
    await em().flush();
    return publicacion;
  },

  /**
   * Oculta los productos en Tiendanube (decisiones de implementación, `PUBLICACION_TIENDANUBE`: la baja en la tienda es
   * siempre lógica). La publicación que sigue existiendo pasa a `OCULTO`, a `DESVINCULADO` si el producto ya no existe
   * en Tiendanube o a `ERROR` con el motivo. Resuelve con el error del último producto que no pudo ocultarse.
   */
  async ocultar(
    publicaciones: PublicacionAOcultar[],
  ): Promise<{ error: unknown }> {
    const { acceso } = await tiendanubeService.acceso();
    let ultimoError: unknown = null;
    for (const { productoId, idExterno } of publicaciones) {
      const publicacion = await this.obtener(productoId);
      try {
        await tiendaOnline.cambiarVisibilidad(acceso, idExterno, false);
        if (publicacion) {
          publicacion.estado = EstadoPublicacion.OCULTO;
          publicacion.ultimoError = null;
          publicacion.fechaSincronizacion = new Date();
        }
      } catch (error) {
        if (productoInexistente(error)) {
          if (publicacion) await desvincular(publicacion);
        } else {
          ultimoError = errorDeTiendanube(error);
          logger.warn(
            { err: error, productoId, idExterno },
            "No se pudo ocultar el producto en Tiendanube",
          );
          if (publicacion) {
            publicacion.estado = EstadoPublicacion.ERROR;
            publicacion.ultimoError =
              `No se pudo ocultar el producto en la tienda. ${mensajeDeError(ultimoError)}`.trim();
          }
        }
      }
      // Al volver a activarlo, la publicación se envía completa
      if (publicacion) {
        publicacion.huella = null;
        publicacion.huellaCatalogo = null;
      }
      await em().flush();
    }
    return { error: ultimoError };
  },

  /** Publicaciones de los productos indicados; los que no se agregaron a la integración no figuran. */
  listar(productoIds: number[]): Promise<PublicacionTiendanube[]> {
    return em().find(
      PublicacionTiendanube,
      { producto: { $in: productoIds } },
      { orderBy: { producto: "asc" } },
    );
  },

  /** Publicación de un producto, o `null` si no se agregó a la integración. */
  obtener(productoId: number): Promise<PublicacionTiendanube | null> {
    return em().findOne(PublicacionTiendanube, { producto: productoId });
  },

  async avisos(productoId: number): Promise<("PESO" | "MEDIDAS")[]> {
    return avisosDeEnvio(
      await em().findOneOrFail(Producto, productoId, {
        populate: ["variantes"],
      }),
    );
  },

  /**
   * Envía el producto a Tiendanube: lo publica, o actualiza su publicación si ya existe (decisiones de implementación,
   * `PUBLICACION_TIENDANUBE`). Si solo cambiaron el precio o el stock, actualiza solo las variantes. Ninguna solicitud a
   * Tiendanube se hace con una transacción abierta: el estado se registra antes y después, y cada identificador que
   * asigna Tiendanube se guarda en el acto. Al terminar, el cambio pendiente queda enviado; un rechazo deja la
   * publicación con error y la falta de respuesta la deja pendiente, para reintentarla.
   */
  async publicar(productoId: number): Promise<PublicacionTiendanube> {
    const { acceso, ubicacionId } = await tiendanubeService.acceso();
    const producto = await productoCompleto(productoId);
    if (producto.tipo === TipoProducto.SERVICIO)
      throw new ApiError(ERRORES.PRODUCTO_SERVICIO);

    let publicacion = await this.obtener(productoId);
    const marca = publicacion?.cambioPendiente ?? null;
    if (!producto.activo) {
      // Un producto inactivo no se publica; si ya estaba publicado, se reintenta ocultarlo
      if (
        !publicacion?.idExterno ||
        publicacion.estado === EstadoPublicacion.DESVINCULADO
      ) {
        if (publicacion)
          await registrarRechazo(
            publicacion,
            new ApiError(ERRORES.PRODUCTO_INACTIVO),
            marca,
          );
        throw new ApiError(ERRORES.PRODUCTO_INACTIVO);
      }
      const resultado = await this.ocultar([
        { productoId, idExterno: publicacion.idExterno },
      ]);
      if (resultado.error) throw resultado.error;
      await cerrarPendiente(publicacion, marca);
      return publicacion;
    }
    const enCurso =
      publicacion?.estado === EstadoPublicacion.PUBLICANDO &&
      Date.now() - publicacion.fechaUltimaModificacion.getTime() <
        PUBLICACION_INTERRUMPIDA_MS;
    if (enCurso) throw new ApiError(ERRORES.EN_CURSO);
    const interrumpida =
      publicacion?.estado === EstadoPublicacion.PUBLICANDO &&
      !publicacion.idExterno;

    publicacion ??= em().create(PublicacionTiendanube, {
      producto,
      estado: EstadoPublicacion.SIN_ENVIAR,
    });
    await em().flush();
    const anterior = publicacion.estado;

    let armada: PublicacionArmada;
    try {
      armada = await armar(
        producto,
        await categoriaRegistrada(producto),
        publicacion,
      );
    } catch (error) {
      await registrarRechazo(publicacion, error, marca);
      throw error;
    }
    // Sin cambios desde la última sincronización exitosa, no se envía nada
    if (
      anterior === EstadoPublicacion.PUBLICADO &&
      publicacion.huella === armada.huella
    ) {
      await cerrarPendiente(publicacion, marca);
      return publicacion;
    }

    if (anterior === EstadoPublicacion.DESVINCULADO)
      publicacion.idExterno = null;
    publicacion.estado = EstadoPublicacion.PUBLICANDO;
    await em().flush();

    const contexto: Contexto = { acceso, ubicacionId, publicacion };
    try {
      const soloVariantes =
        publicacion.idExterno &&
        anterior === EstadoPublicacion.PUBLICADO &&
        armada.datos.categoriaId !== null &&
        publicacion.huellaCatalogo === armada.huellaCatalogo;
      if (soloVariantes) {
        await actualizarVariantes(contexto, armada);
      } else {
        if (armada.datos.categoriaId === null) {
          armada = await armar(
            producto,
            await categoriaEnTienda(acceso, producto.categoria),
            publicacion,
          );
        }
        if (publicacion.idExterno) await actualizar(contexto, armada);
        else await crear(contexto, armada, interrumpida);
      }
      publicacion.estado = EstadoPublicacion.PUBLICADO;
      publicacion.ultimoError = null;
      publicacion.fechaSincronizacion = new Date();
      publicacion.huella = armada.huella;
      publicacion.huellaCatalogo = armada.huellaCatalogo;
      await cerrarPendiente(publicacion, marca);
      return publicacion;
    } catch (error) {
      if (publicacion.idExterno && productoInexistente(error)) {
        // El producto se eliminó en Tiendanube: se desvincula y se ofrece publicarlo de nuevo
        await desvincular(publicacion);
        await cerrarPendiente(publicacion, marca);
        return publicacion;
      }
      const traducido = errorDeTiendanube(error);
      if (error instanceof TiendanubeNoDisponible)
        await registrarFaltaDeRespuesta(publicacion, traducido);
      else await registrarRechazo(publicacion, traducido, marca);
      throw traducido;
    }
  },
};

/** Datos de un producto para el listado de Integraciones: precio y stock que se publican. */
export function datosPublicados(
  producto: Producto,
  publicacion: PublicacionTiendanube,
  stockSeguridad: number,
): { precio: number | null; stock: number } {
  const variantes = variantesPublicables(producto);
  return {
    precio: publicacion.precioTienda ?? precioVigente(producto),
    stock: variantes.reduce(
      (total, variante) =>
        total +
        Math.max(0, (variante.stock?.cantidadDisponible ?? 0) - stockSeguridad),
      0,
    ),
  };
}

/** Marca la publicación como desvinculada: el producto ya no existe en Tiendanube. */
export async function marcarDesvinculada(
  publicacion: PublicacionTiendanube,
): Promise<void> {
  await desvincular(publicacion);
  await em().flush();
}

/**
 * Precio, precio promocional y stock que corresponden a cada variante publicada, por su identificador en Tiendanube.
 * Con un producto sin precio, no informa ninguna.
 */
export async function variantesEsperadas(
  publicacion: PublicacionTiendanube,
): Promise<
  Map<
    string,
    { precio: string; precioPromocional: string | null; stock: number }
  >
> {
  const producto = await productoCompleto(publicacion.producto.id);
  const esperadas = new Map<
    string,
    { precio: string; precioPromocional: string | null; stock: number }
  >();
  let armada: PublicacionArmada;
  try {
    armada = await armar(
      producto,
      await categoriaRegistrada(producto),
      publicacion,
    );
  } catch {
    return esperadas;
  }
  const vinculos = await em().find(
    VarianteTiendanube,
    { publicacion },
    { populate: ["variante"] },
  );
  for (const { variante, datos } of armada.variantes) {
    const vinculo = vinculos.find((v) => v.variante?.id === variante.id);
    if (vinculo) {
      esperadas.set(vinculo.idExterno, {
        precio: datos.precio,
        precioPromocional: datos.precioPromocional,
        stock: datos.stock,
      });
    }
  }
  return esperadas;
}
