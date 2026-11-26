import { z } from 'zod';
import { permisoSchema } from '../../shared/auth/permisos';

export const rolFilaDto = z
  .object({
    id: z.number().int(),
    nombre: z.string(),
    /** Cantidad de permisos vigentes del catálogo que tiene el rol. */
    cantidadPermisos: z.number().int(),
    /** Cantidad de usuarios activos con este rol. */
    usuariosActivos: z.number().int(),
    activo: z.boolean(),
  })
  .meta({ id: 'RolFila' });
export type RolFilaDto = z.infer<typeof rolFilaDto>;

export const rolDetalleDto = rolFilaDto
  .extend({
    descripcion: z.string(),
    /** Permisos vigentes del rol, en el orden del catálogo. */
    permisos: z.array(permisoSchema),
  })
  .meta({ id: 'RolDetalle' });
export type RolDetalleDto = z.infer<typeof rolDetalleDto>;

