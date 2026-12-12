import { em } from '../../shared/db/orm';
import { logger } from '../../shared/logger';
import { ApiError } from '../../shared/http/api-error';
import { archivosService } from '../archivos/archivos.service';
import { Categoria } from '../categorias/categoria.entity';
import { DatosFiscales } from '../datos-fiscales/datos-fiscales.entity';
import { Producto, TipoProducto } from '../productos/producto.entity';
import type { VarianteFoto } from '../productos/variante-foto.entity';
import {
  CategoriaTiendanube,
  EstadoPublicacion,
  FotoTiendanube,
  PublicacionTiendanube,
  VarianteTiendanube,
} from './publicacion-tiendanube.entity';
import { TiendanubeRechazo, type AccesoTienda, type ActualizacionVariante, type CategoriaTienda } from './tiendanube';
import { categoriaExistenteEnTienda } from './tiendanube.categorias';
import { armarPublicacion, avisosDeEnvio, precioVigente, type PublicacionArmada } from './tiendanube.armado';
import { tiendaOnline } from './tiendanube.cliente';
import { ERRORES } from './tiendanube.errors';
import { errorDeTiendanube, tiendanubeService } from './tiendanube.service';

/** Tiempo tras el cual una publicación que quedó en curso se considera interrumpida y se puede reintentar. */
const PUBLICACION_INTERRUMPIDA_MS = 2 * 60 * 1000;

const EXTENSIONES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

interface Contexto {
  acceso: AccesoTienda;
  ubicacionId: string | null;
  publicacion: PublicacionTiendanube;
}

async function productoCompleto(id: number): Promise<Producto> {
  return em().findOneOrFail(Producto, id, {
    populate: ['variantes', 'variantes.fotos', 'variantes.stock', 'precios', 'categoria'],
  });
}

/** Categorías desde la raíz hasta la del producto. */
async function ramaDeCategorias(categoria: Categoria): Promise<Categoria[]> {
  const rama: Categoria[] = [];
  let actual: Categoria | null | undefined = categoria;
  while (actual) {
    await em().populate(actual, ['padre']);
    rama.unshift(actual);
    actual = actual.padre;
  }
  return rama;
}

/**
 * Identificador en Tiendanube de la categoría del producto. La rama que falte se crea de la raíz a la hoja, y cada
 * categoría creada se registra en el acto, para no repetirla si la publicación se interrumpe.
 */
async function categoriaEnTienda(acceso: AccesoTienda, categoria: Categoria): Promise<string> {
  let padreId: string | null = null;
  const enTienda: { lista?: CategoriaTienda[] } = {};
  for (const nivel of await ramaDeCategorias(categoria)) {
    const vinculo: CategoriaTiendanube | null = await em().findOne(CategoriaTiendanube, { categoria: nivel });
    if (vinculo) {
      padreId = vinculo.idExterno;
      continue;
    }
    // Una categoría con el mismo nombre que ya existe en la tienda se vincula en lugar de crear otra igual
    const idExterno: string =
      (await categoriaExistenteEnTienda(acceso, nivel.nombre, padreId, enTienda)) ??
      (await tiendaOnline.crearCategoria(acceso, nivel.nombre, padreId));
    em().create(CategoriaTiendanube, { categoria: nivel, idExterno });
    await em().flush();
    padreId = idExterno;
  }
  return padreId as string;
}

async function armar(producto: Producto, categoriaId: string | null): Promise<PublicacionArmada> {
  const precio = precioVigente(producto);
  if (precio === null || precio <= 0) throw new ApiError(ERRORES.SIN_PRECIO);
  const fiscales = await em().findOne(DatosFiscales, { id: { $gt: 0 } });
  return armarPublicacion(producto, {
    precio,
    preciosIncluyenIva: fiscales?.preciosIncluyenIva ?? true,
    alicuotaIvaGeneral: Number(fiscales?.alicuotaIvaGeneral ?? 21),
    categoriaId,
  });
}

async function subirFoto(contexto: Contexto, foto: VarianteFoto, posicion: number): Promise<void> {
  const archivo = await archivosService.obtener(foto.clave);
  if (!archivo) return;
  const idExterno = await tiendaOnline.subirImagen(contexto.acceso, contexto.publicacion.idExterno as string, {
    nombreArchivo: `foto-${foto.id}.${EXTENSIONES[archivo.tipo] ?? 'jpg'}`,
    contenido: archivo.contenido,
    posicion,
  });
  em().create(FotoTiendanube, {
    publicacion: contexto.publicacion,
    foto,
    idExterno,
    posicion,
  });
  await em().flush();
}

/** Actualiza todas las variantes vinculadas, con la foto con la que se muestra cada una. */
async function actualizarVariantes(contexto: Contexto, armada: PublicacionArmada): Promise<void> {
  const vinculos = await em().find(
    VarianteTiendanube,
    { publicacion: contexto.publicacion },
    { populate: ['variante'] },
  );
  const fotos = await em().find(FotoTiendanube, { publicacion: contexto.publicacion }, { populate: ['foto'] });
  const imagenDeFoto = new Map(fotos.filter((f) => f.foto).map((f) => [f.foto!.id, f.idExterno]));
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
async function crear(contexto: Contexto, armada: PublicacionArmada, interrumpida: boolean): Promise<void> {
  for (const { datos } of armada.variantes) {
    const existente = await tiendaOnline.buscarPorSku(contexto.acceso, datos.sku);
    if (!existente) continue;
    if (!interrumpida) throw new ApiError(ERRORES.SKU_EXISTENTE, { detalle: datos.sku });
    contexto.publicacion.idExterno = existente;
    const enTienda = await tiendaOnline.listarVariantes(contexto.acceso, existente);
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

  for (const [indice, foto] of armada.fotos.entries()) await subirFoto(contexto, foto, indice + 1);
  await actualizarVariantes(contexto, armada);
}

/**
 * Actualiza una publicación existente: reconcilia las variantes con las de Tiendanube (elimina las duplicadas y las que
 * ya no se publican, y crea las nuevas, sin dejar el producto sin variantes), actualiza los datos generales y las fotos,
 * y por último el precio, el stock y los datos de cada variante.
 */
async function actualizar(contexto: Contexto, armada: PublicacionArmada): Promise<void> {
  const { acceso, publicacion, ubicacionId } = contexto;
  const productoId = publicacion.idExterno as string;

  await tiendaOnline.actualizarProducto(acceso, productoId, armada.datos);

  const enTienda = await tiendaOnline.listarVariantes(acceso, productoId);
  const vinculos = await em().find(VarianteTiendanube, { publicacion }, { populate: ['variante'] });
  const publicables = new Set(armada.variantes.map((v) => v.variante.id));
  let restantes = enTienda.length;

  // Vínculos de variantes que ya no se publican o que ya no existen en Tiendanube
  for (const vinculo of vinculos) {
    const existe = enTienda.some((v) => v.id === vinculo.idExterno);
    if (existe && vinculo.variante && publicables.has(vinculo.variante.id)) continue;
    if (existe && restantes > 1) {
      await tiendaOnline.eliminarVariante(acceso, productoId, vinculo.idExterno);
      restantes--;
    }
    em().remove(vinculo);
  }
  await em().flush();

  // Variantes nuevas en el sistema
  const vigentes = await em().find(VarianteTiendanube, { publicacion }, { populate: ['variante'] });
  for (const { variante, datos } of armada.variantes) {
    if (vigentes.some((v) => v.variante?.id === variante.id)) continue;
    const creada = await tiendaOnline.crearVariante(acceso, productoId, datos, ubicacionId);
    em().create(VarianteTiendanube, {
      publicacion,
      variante,
      idExterno: creada.id,
    });
    await em().flush();
    restantes++;
  }

  // Variantes de Tiendanube sin vínculo: las que duplica el editor de Tiendanube o las que quedaron de otro intento
  const vinculadas = new Set((await em().find(VarianteTiendanube, { publicacion })).map((v) => v.idExterno));
  for (const variante of enTienda) {
    if (vinculadas.has(variante.id) || restantes <= 1) continue;
    await tiendaOnline.eliminarVariante(acceso, productoId, variante.id);
    restantes--;
  }

  // Fotos quitadas en el sistema y fotos nuevas
  const fotos = await em().find(FotoTiendanube, { publicacion }, { populate: ['foto'] });
  const vigentesDeFoto = new Set(armada.fotos.map((foto) => foto.id));
  for (const foto of fotos) {
    if (foto.foto && vigentesDeFoto.has(foto.foto.id)) continue;
    try {
      await tiendaOnline.eliminarImagen(acceso, productoId, foto.idExterno);
    } catch (error) {
      if (!(error instanceof TiendanubeRechazo && error.status === 404)) throw error;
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
  return error instanceof ApiError ? [error.message, error.detalle].filter(Boolean).join(' ') : 'Error interno.';
}

/** El producto ya no existe en Tiendanube: se quitan sus vínculos y se ofrece publicarlo de nuevo. */
async function desvincular(publicacion: PublicacionTiendanube): Promise<void> {
  await em().nativeDelete(VarianteTiendanube, { publicacion });
  await em().nativeDelete(FotoTiendanube, { publicacion });
  publicacion.estado = EstadoPublicacion.DESVINCULADO;
  publicacion.ultimoError = null;
  publicacion.huella = null;
}

/** Si el error es la inexistencia del producto en Tiendanube. */
function productoInexistente(error: unknown): boolean {
  return error instanceof TiendanubeRechazo && error.status === 404;
}

/** Publicación de un producto que se oculta: su identificador en Tiendanube se conserva aunque el producto se elimine. */
export interface PublicacionAOcultar {
  productoId: number;
  idExterno: string;
}

export const publicacionService = {
  /**
   * Oculta los productos en Tiendanube (decisiones de implementación, `PUBLICACION_TIENDANUBE`: la baja en la tienda es
   * siempre lógica). La publicación que sigue existiendo pasa a `OCULTO`, a `DESVINCULADO` si el producto ya no existe
   * en Tiendanube o a `ERROR` con el motivo. Resuelve con el error del último producto que no pudo ocultarse.
   */
  async ocultar(publicaciones: PublicacionAOcultar[]): Promise<{ error: unknown }> {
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
          logger.warn({ err: error, productoId, idExterno }, 'No se pudo ocultar el producto en Tiendanube');
          if (publicacion) {
            publicacion.estado = EstadoPublicacion.ERROR;
            publicacion.ultimoError =
              `No se pudo ocultar el producto en la tienda. ${mensajeDeError(ultimoError)}`.trim();
          }
        }
      }
      // Al volver a activarlo, la publicación se envía completa
      if (publicacion) publicacion.huella = null;
      await em().flush();
    }
    return { error: ultimoError };
  },

  /** Publicaciones de los productos indicados; los que nunca se publicaron no figuran. */
  listar(productoIds: number[]): Promise<PublicacionTiendanube[]> {
    return em().find(PublicacionTiendanube, { producto: { $in: productoIds } }, { orderBy: { producto: 'asc' } });
  },

  /** Publicación de un producto, o `null` si nunca se publicó. */
  obtener(productoId: number): Promise<PublicacionTiendanube | null> {
    return em().findOne(PublicacionTiendanube, { producto: productoId });
  },

  async avisos(productoId: number): Promise<('PESO' | 'MEDIDAS')[]> {
    return avisosDeEnvio(
      await em().findOneOrFail(Producto, productoId, {
        populate: ['variantes'],
      }),
    );
  },

  /**
   * Publica el producto en Tiendanube, o actualiza su publicación si ya existe (decisiones de implementación,
   * `PUBLICACION_TIENDANUBE`). Ninguna solicitud a Tiendanube se hace con una transacción abierta: el estado se
   * registra antes y después, y cada identificador que asigna Tiendanube se guarda en el acto.
   */
  async publicar(productoId: number): Promise<PublicacionTiendanube> {
    const { acceso, ubicacionId } = await tiendanubeService.acceso();
    const producto = await productoCompleto(productoId);
    if (producto.tipo === TipoProducto.SERVICIO) throw new ApiError(ERRORES.PRODUCTO_SERVICIO);

    let publicacion = await this.obtener(productoId);
    if (!producto.activo) {
      // Un producto inactivo no se publica; si ya estaba publicado, se reintenta ocultarlo
      if (!publicacion?.idExterno || publicacion.estado === EstadoPublicacion.DESVINCULADO) {
        throw new ApiError(ERRORES.PRODUCTO_INACTIVO);
      }
      const resultado = await this.ocultar([{ productoId, idExterno: publicacion.idExterno }]);
      if (resultado.error) throw resultado.error;
      return publicacion;
    }
    const enCurso =
      publicacion?.estado === EstadoPublicacion.PUBLICANDO &&
      Date.now() - publicacion.fechaUltimaModificacion.getTime() < PUBLICACION_INTERRUMPIDA_MS;
    if (enCurso) throw new ApiError(ERRORES.EN_CURSO);
    const interrumpida = publicacion?.estado === EstadoPublicacion.PUBLICANDO && !publicacion.idExterno;

    // Sin cambios desde la última sincronización exitosa, no se envía nada
    const armadaPrevia = await armar(producto, null);
    if (
      publicacion?.estado === EstadoPublicacion.PUBLICADO &&
      publicacion.huella === (await huellaConCategoria(producto, armadaPrevia))
    ) {
      return publicacion;
    }

    publicacion ??= em().create(PublicacionTiendanube, {
      producto,
      estado: EstadoPublicacion.PUBLICANDO,
    });
    if (publicacion.estado === EstadoPublicacion.DESVINCULADO) publicacion.idExterno = null;
    publicacion.estado = EstadoPublicacion.PUBLICANDO;
    await em().flush();

    const contexto: Contexto = { acceso, ubicacionId, publicacion };
    try {
      const armada = await armar(producto, await categoriaEnTienda(acceso, producto.categoria));
      if (publicacion.idExterno) {
        await actualizar(contexto, armada);
      } else {
        await crear(contexto, armada, interrumpida);
      }
      publicacion.estado = EstadoPublicacion.PUBLICADO;
      publicacion.ultimoError = null;
      publicacion.fechaSincronizacion = new Date();
      publicacion.huella = armada.huella;
      await em().flush();
      return publicacion;
    } catch (error) {
      if (publicacion.idExterno && productoInexistente(error)) {
        // El producto se eliminó en Tiendanube: se desvincula y se ofrece publicarlo de nuevo
        await desvincular(publicacion);
        await em().flush();
        return publicacion;
      }
      const traducido = errorDeTiendanube(error);
      publicacion.estado = EstadoPublicacion.ERROR;
      publicacion.ultimoError = mensajeDeError(traducido);
      publicacion.huella = null;
      await em().flush();
      throw traducido;
    }
  },
};

/** Huella de lo que se publicaría, con la categoría ya registrada en Tiendanube, si existe. */
async function huellaConCategoria(producto: Producto, armadaSinCategoria: PublicacionArmada): Promise<string> {
  const vinculo = await em().findOne(CategoriaTiendanube, {
    categoria: producto.categoria,
  });
  if (!vinculo) return armadaSinCategoria.huella;
  return (await armar(producto, vinculo.idExterno)).huella;
}
