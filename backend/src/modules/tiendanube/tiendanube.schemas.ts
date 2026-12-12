import { z } from 'zod';

/** Parámetros del retorno de la autorización: los que agrega Tiendanube a la dirección de redirección. */
export const retornoQuerySchema = z.object({
  code: z.string().trim().min(1).max(500).optional(),
  state: z.string().trim().min(1).max(500).optional(),
  error: z.string().trim().max(500).optional(),
});
export type RetornoQueryDto = z.infer<typeof retornoQuerySchema>;

export const productoIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});
export type ProductoIdParamsDto = z.infer<typeof productoIdParamsSchema>;

/** Las rutas de la conexión no reciben parámetros. */
export const sinParametrosSchema = z.object({}).strict();
