import { z } from 'zod';
import { permisoSchema } from '../../shared/auth/permisos';
import { esquemaPagina, filtroInactivos } from '../../shared/http/paginacion';

const campos = {
  nombre: z.string().trim().min(1).max(80),
  descripcion: z.string().trim().min(1).max(255),
  /**
   * Códigos del catálogo de permisos (`shared/auth/permisos.ts`), al menos uno. Un código fuera del catálogo responde
   * `VALOR_NO_PERMITIDO`; los repetidos se guardan una sola vez.
   */
  permisos: z.array(permisoSchema).min(1),
};

export const rolAltaSchema = z.object(campos).strict().meta({ id: 'RolAlta' });
export type RolAltaDto = z.infer<typeof rolAltaSchema>;

/** Formulario completo de edición (convenciones, sección 3.2). El estado se cambia con eliminar y reactivar. */
export const rolEdicionSchema = z.object(campos).strict().meta({ id: 'RolEdicion' });
export type RolEdicionDto = z.infer<typeof rolEdicionSchema>;

export const rolPaginaSchema = esquemaPagina({
  ordenables: ['nombre', 'id'],
  filtros: { ...filtroInactivos },
});
export type RolPaginaDto = z.infer<typeof rolPaginaSchema>;
