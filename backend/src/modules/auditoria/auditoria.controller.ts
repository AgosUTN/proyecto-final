import type { Request, Response } from 'express';
import { ObjetoAuditoriaMapper } from './auditoria.mapper';
import type { AuditoriaPaginaDto } from './auditoria.schemas';
import { auditoriaService as service } from './auditoria.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: AuditoriaPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(ObjetoAuditoriaMapper.fila) });
  },
};
