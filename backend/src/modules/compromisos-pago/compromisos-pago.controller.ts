import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { CompromisoPagoMapper } from './compromisos-pago.mapper';
import type {
  CompromisoPagoPaginaDto,
  MoraQueryDto,
  PagoAltaDto,
  ReclamoAltaDto,
  VencimientosQueryDto,
} from './compromisos-pago.schemas';
import { compromisosPagoService as service } from './compromisos-pago.service';
import { vencimientosService } from './compromisos-pago.vencimientos';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: CompromisoPagoPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(CompromisoPagoMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: CompromisoPagoMapper.detalle(await service.obtener(id)) });
  },

  async vencimientos(_req: Request, res: Response) {
    const { proveedorId }: VencimientosQueryDto = res.locals.validado.query;
    res.json({ datos: CompromisoPagoMapper.vencimientos(await vencimientosService.agenda(proveedorId)) });
  },

  async contarVencimientos(_req: Request, res: Response) {
    res.json({ datos: await vencimientosService.contar() });
  },

  async mora(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const { fecha }: MoraQueryDto = res.locals.validado.query;
    res.json({ datos: CompromisoPagoMapper.mora(await service.mora(id, fecha)) });
  },

  async pagar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: PagoAltaDto = res.locals.validado.body;
    res.json({ datos: CompromisoPagoMapper.detalle(await service.pagar(id, dto)) });
  },

  async abrirReclamo(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: ReclamoAltaDto = res.locals.validado.body;
    res.json({ datos: CompromisoPagoMapper.detalle(await service.abrirReclamo(id, dto)) });
  },

  async resolverReclamo(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: CompromisoPagoMapper.detalle(await service.resolverReclamo(id)) });
  },
};
