import { z } from 'zod';
import { ENTIDADES_AUDITADAS } from '../../shared/db/auditada';
import { esquemaPagina } from '../../shared/http/paginacion';
import { AccionAuditoria } from './objeto-auditoria.entity';

/** Instante ISO 8601 con zona horaria: el frontend envía el inicio del día en la zona de Argentina. */
const instante = z.iso.datetime({ offset: true }).pipe(z.coerce.date()).optional();

export const auditoriaPaginaSchema = esquemaPagina({
  ordenables: ['fechaHora', 'id'],
  filtros: {
    /** Solo los cambios de esa entidad. */
    entidad: z.enum(ENTIDADES_AUDITADAS).optional(),
    /** Solo los cambios de ese registro de la entidad. */
    idEntidad: z.coerce.number().int().positive().optional(),
    /** Solo los cambios que hizo ese usuario. */
    usuarioId: z.coerce.number().int().positive().optional(),
    accion: z.enum(AccionAuditoria).optional(),
    /** Cambios desde este instante, inclusive. */
    desde: instante,
    /** Cambios anteriores a este instante, sin incluirlo. */
    hasta: instante,
  },
}).refine((query) => !query.desde || !query.hasta || query.desde < query.hasta, { path: ['hasta'] });
export type AuditoriaPaginaDto = z.infer<typeof auditoriaPaginaSchema>;
