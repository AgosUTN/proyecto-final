import { z } from 'zod';

/** Parámetros del retorno de la autorización: los que agrega Tiendanube a la dirección de redirección. */
export const retornoQuerySchema = z.object({
  code: z.string().trim().min(1).max(500).optional(),
  state: z.string().trim().min(1).max(500).optional(),
  error: z.string().trim().max(500).optional(),
});
export type RetornoQueryDto = z.infer<typeof retornoQuerySchema>;

/** Productos del listado cuyas publicaciones se consultan: identificadores separados por comas, hasta 100. */
export const publicacionesQuerySchema = z
  .object({
    ids: z
      .string()
      .trim()
      .regex(/^\d{1,10}(,\d{1,10}){0,99}$/)
      .transform((ids) => [...new Set(ids.split(',').map(Number))]),
  })
  .strict();
export type PublicacionesQueryDto = z.infer<typeof publicacionesQuerySchema>;

export const productoIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});
export type ProductoIdParamsDto = z.infer<typeof productoIdParamsSchema>;

/** Datos de la aplicación de Tiendanube (Parámetros › Tiendanube). */
export const aplicacionTiendanubeSchema = z
  .object({
    /** Identificador de la aplicación en el portal de socios de Tiendanube. */
    appId: z
      .string()
      .trim()
      .regex(/^\d{1,20}$/),
    /** Nombre con el que la aplicación se identifica ante Tiendanube. */
    nombre: z.string().trim().min(1).max(100),
    correoContacto: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    /** Clave secreta; `null` conserva la guardada. Nunca se devuelve. */
    secreto: z.string().trim().min(1).max(200).nullable(),
  })
  .strict()
  .meta({ id: 'AplicacionTiendanube' });
export type AplicacionTiendanubeDto = z.infer<typeof aplicacionTiendanubeSchema>;

/** Las rutas de la conexión no reciben parámetros. */
export const sinParametrosSchema = z.object({}).strict();
