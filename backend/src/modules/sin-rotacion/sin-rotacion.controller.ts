import type { Request, Response } from 'express';
import { centavosAMonto } from '../../shared/dinero';
import { SinRotacionMapper } from './sin-rotacion.mapper';
import type { SinRotacionPaginaDto } from './sin-rotacion.schemas';
import { sinRotacionService as service } from './sin-rotacion.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: SinRotacionPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({
      ...pagina,
      datos: pagina.datos.map(SinRotacionMapper.fila),
      valorInmovilizado: centavosAMonto(pagina.valorInmovilizado),
    });
  },
};
