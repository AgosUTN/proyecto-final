import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { ComprobanteMapper } from './comprobantes.mapper';
import type {
  ArchivoConsultaDto,
  ComprobantePaginaDto,
  FacturaAltaDto,
  FacturaLoteDto,
  NotaCancelacionDto,
  NotaCreditoAltaDto,
  ReintegroDto,
  VentaParamsDto,
} from './comprobantes.schemas';
import { comprobantesService as service } from './comprobantes.service';
import { notasCreditoService as notas } from './notas-credito.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: ComprobantePaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(ComprobanteMapper.fila) });
  },

  async facturar(_req: Request, res: Response) {
    const dto: FacturaAltaDto = res.locals.validado.body;
    res.status(201).json({ datos: ComprobanteMapper.fila(await service.facturar(dto)) });
  },

  async facturarLote(_req: Request, res: Response) {
    const dto: FacturaLoteDto = res.locals.validado.body;
    const { emitidos, rechazadas } = await service.facturarLote(dto);
    res.json({ datos: { emitidos: emitidos.map(ComprobanteMapper.fila), rechazadas } });
  },

  async autorizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ComprobanteMapper.fila(await service.autorizar(id)) });
  },

  async emitirNotaDeCancelacion(_req: Request, res: Response) {
    const { ventaId }: NotaCancelacionDto = res.locals.validado.body;
    res.status(201).json({ datos: ComprobanteMapper.fila(await service.emitirNotaDeCancelacion(ventaId)) });
  },

  async acreditacion(_req: Request, res: Response) {
    const { ventaId }: VentaParamsDto = res.locals.validado.params;
    res.json({ datos: ComprobanteMapper.acreditacion(await notas.acreditacion(ventaId)) });
  },

  async emitirNotaDeCredito(_req: Request, res: Response) {
    const dto: NotaCreditoAltaDto = res.locals.validado.body;
    res.status(201).json({ datos: ComprobanteMapper.fila(await notas.emitir(dto)) });
  },

  async reintegrar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: ReintegroDto = res.locals.validado.body;
    res.json({ datos: ComprobanteMapper.fila(await notas.reintegrar(id, dto)) });
  },

  async anular(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    await service.anular(id);
    res.json({ datos: { baja: 'fisica' } });
  },

  async archivo(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const { formato }: ArchivoConsultaDto = res.locals.validado.query;
    const archivo = await service.obtenerArchivo(id, formato);
    // El archivo no cambia una vez generado, salvo el de un comprobante pendiente, que cambia cuando ARCA lo autoriza
    res
      // El archivo de un ticket cambia si se edita su venta: el navegador confirma siempre si tiene el vigente
      .set('Cache-Control', archivo.definitivo ? 'private, no-cache' : 'no-store')
      .set('Content-Disposition', `inline; filename="${archivo.nombre}"`)
      .type(archivo.tipo)
      .send(archivo.contenido);
  },
};
