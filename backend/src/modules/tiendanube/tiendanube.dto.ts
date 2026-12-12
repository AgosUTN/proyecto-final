import { z } from 'zod';
import { EstadoPublicacion } from './publicacion-tiendanube.entity';

export const aplicacionConfiguradaDto = z
  .object({
    appId: z.string(),
    nombre: z.string(),
    correoContacto: z.string(),
  })
  .meta({ id: 'AplicacionTiendanubeConfigurada' });

export const conexionTiendanubeDto = z
  .object({
    /** Datos de la aplicación de Tiendanube; `null` si no se configuraron. La clave secreta nunca se devuelve. */
    aplicacion: aplicacionConfiguradaDto.nullable(),
    vinculada: z.boolean(),
    /** `simulado`: la tienda es una simulación en memoria, sin comunicación con Tiendanube. */
    servicio: z.enum(['simulado', 'api']),
    tiendaId: z.string().nullable(),
    nombreTienda: z.string().nullable(),
    urlTienda: z.string().nullable(),
    /** Permisos otorgados a la aplicación: `write_products`, `read_locations`. */
    permisos: z.array(z.string()),
    /** Fecha y hora de la vinculación (ISO 8601, UTC). */
    fechaVinculacion: z.iso.datetime().nullable(),
  })
  .meta({ id: 'ConexionTiendanube' });
export type ConexionTiendanubeDto = z.infer<typeof conexionTiendanubeDto>;

export const direccionAutorizacionDto = z
  .object({
    /** Dirección a la que se dirige el navegador para autorizar la aplicación en la tienda. */
    direccion: z.string(),
  })
  .meta({ id: 'DireccionAutorizacionTiendanube' });
export type DireccionAutorizacionDto = z.infer<typeof direccionAutorizacionDto>;

export const importacionCategoriasDto = z
  .object({
    creadas: z.number().int(),
    vinculadas: z.number().int(),
    /** Categorías de Tiendanube que no se importaron, con el motivo. */
    omitidas: z.array(z.object({ nombre: z.string(), motivo: z.string() })),
  })
  .meta({ id: 'ImportacionCategoriasTiendanube' });
export type ImportacionCategoriasDto = z.infer<typeof importacionCategoriasDto>;

export const publicacionTiendanubeDto = z
  .object({
    productoId: z.number().int(),
    /** `null` si el producto nunca se publicó. */
    estado: z.enum(EstadoPublicacion).nullable(),
    idExterno: z.string().nullable(),
    url: z.string().nullable(),
    ultimoError: z.string().nullable(),
    /** Fecha y hora de la última sincronización exitosa (ISO 8601, UTC). */
    fechaSincronizacion: z.iso.datetime().nullable(),
    /** Datos que faltan para que Tiendanube calcule el envío: `PESO`, `MEDIDAS`. */
    avisos: z.array(z.enum(['PESO', 'MEDIDAS'])),
  })
  .meta({ id: 'PublicacionTiendanube' });
export type PublicacionTiendanubeDto = z.infer<typeof publicacionTiendanubeDto>;

/** Estado de la publicación de un producto en el listado de productos. */
export const publicacionResumenDto = z
  .object({
    productoId: z.number().int(),
    estado: z.enum(EstadoPublicacion),
    url: z.string().nullable(),
  })
  .meta({ id: 'PublicacionTiendanubeResumen' });
export type PublicacionResumenDto = z.infer<typeof publicacionResumenDto>;
