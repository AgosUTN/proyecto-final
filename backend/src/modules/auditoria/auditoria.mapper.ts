import type { EntidadAuditada } from '../../shared/db/auditada';
import type { ObjetoAuditoriaFilaDto } from './auditoria.dto';
import type { ObjetoAuditoria } from './objeto-auditoria.entity';

/** Requiere `usuario` cargado. */
export const ObjetoAuditoriaMapper = {
  fila: (o: ObjetoAuditoria): ObjetoAuditoriaFilaDto => ({
    id: o.id,
    fechaHora: o.fechaHora.toISOString(),
    usuarioId: o.usuario.id,
    usuario: o.usuario.nombreUsuario,
    entidad: o.entidad as EntidadAuditada,
    idEntidad: o.idEntidad,
    accion: o.accion,
    motivoSistema: o.motivoSistema,
  }),
};
