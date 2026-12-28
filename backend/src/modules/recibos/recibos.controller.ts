import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { ReciboMapper } from './recibos.mapper';
import type { ReciboPaginaDto } from './recibos.schemas';
import { recibosService as service } from './recibos.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: ReciboPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(ReciboMapper.fila) });
  },

  async anular(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ReciboMapper.fila(await service.anular(id)) });
  },

  async archivo(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const { contenido, nombre } = await service.archivo(id);
    res
      // Anular el recibo cambia su archivo
      .set('Cache-Control', 'no-store')
      .set('Content-Disposition', `inline; filename="${nombre}"`)
      .type('application/pdf')
      .send(contenido);
  },
};
