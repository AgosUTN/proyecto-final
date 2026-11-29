import type { FilterQuery } from '@mikro-orm/mysql';
import { em } from '../../shared/db/orm';
import { paginar } from '../../shared/http/paginacion';
import type { AuditoriaPaginaDto } from './auditoria.schemas';
import { ObjetoAuditoria } from './objeto-auditoria.entity';

/**
 * Consulta de la auditoría. Los registros los escribe solo `AuditoriaSubscriber` y son inmutables (RNS-AUD-03): el
 * servicio no ofrece altas, ediciones ni bajas.
 */
export const auditoriaService = {
  listar(query: AuditoriaPaginaDto) {
    const where: FilterQuery<ObjetoAuditoria> = {};
    if (query.entidad !== undefined) where.entidad = query.entidad;
    if (query.idEntidad !== undefined) where.idEntidad = query.idEntidad;
    if (query.usuarioId !== undefined) where.usuario = query.usuarioId;
    if (query.accion !== undefined) where.accion = query.accion;
    if (query.desde || query.hasta) {
      where.fechaHora = {
        ...(query.desde && { $gte: query.desde }),
        ...(query.hasta && { $lt: query.hasta }),
      };
    }
    return paginar(em(), ObjetoAuditoria, query, { buscarEn: ['motivoSistema'], where, populate: ['usuario'] });
  },
};
