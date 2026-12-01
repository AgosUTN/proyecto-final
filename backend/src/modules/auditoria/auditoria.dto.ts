import { z } from 'zod';
import { ENTIDADES_AUDITADAS } from '../../shared/db/auditada';
import { AccionAuditoria } from './objeto-auditoria.entity';

export const objetoAuditoriaFilaDto = z
  .object({
    id: z.number().int(),
    /** Fecha y hora del cambio (ISO 8601, UTC). */
    fechaHora: z.iso.datetime(),
    usuarioId: z.number().int(),
    /** Nombre de usuario de quien hizo el cambio. */
    usuario: z.string(),
    entidad: z.enum(ENTIDADES_AUDITADAS),
    idEntidad: z.number().int(),
    accion: z.enum(AccionAuditoria),
    /** `ACCION_CAMPO_FROM_VALOR_ANTERIOR_TO_VALOR_NUEVO` (RNS-AUD-04). */
    motivoSistema: z.string(),
  })
  .meta({ id: 'ObjetoAuditoriaFila' });
export type ObjetoAuditoriaFilaDto = z.infer<typeof objetoAuditoriaFilaDto>;
