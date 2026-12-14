import type { Request, Response } from 'express';
import { permisosDeRol } from '../../shared/auth/permisos';
import type { IdParamsDto } from '../../shared/http/validar';
import { ComprobanteProveedorMapper, PorFacturarMapper } from './comprobantes-proveedor.mapper';
import type {
  ComprobanteProveedorPaginaDto,
  FacturaAltaDto,
  NotaCreditoAltaDto,
  PorFacturarPaginaDto,
  PropuestaQueryDto,
} from './comprobantes-proveedor.schemas';
import { comprobantesProveedorService as service } from './comprobantes-proveedor.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: ComprobanteProveedorPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(ComprobanteProveedorMapper.fila) });
  },

  async ordenesPorFacturar(_req: Request, res: Response) {
    const query: PorFacturarPaginaDto = res.locals.validado.query;
    const pagina = await service.ordenesPorFacturar(query);
    res.json({ ...pagina, datos: pagina.datos.map(PorFacturarMapper.orden) });
  },

  async remitosPorFacturar(_req: Request, res: Response) {
    const query: PorFacturarPaginaDto = res.locals.validado.query;
    const pagina = await service.remitosPorFacturar(query);
    res.json({ ...pagina, datos: pagina.datos.map(PorFacturarMapper.remito) });
  },

  async propuesta(_req: Request, res: Response) {
    const { proveedorId }: PropuestaQueryDto = res.locals.validado.query;
    res.json({ datos: PorFacturarMapper.propuesta(await service.propuesta(proveedorId)) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ComprobanteProveedorMapper.detalle(await service.obtener(id)) });
  },

  async crearFactura(_req: Request, res: Response) {
    const dto: FacturaAltaDto = res.locals.validado.body;
    const detalle = await service.crearFactura(dto, permisosDeRol(res.locals.usuario.rol));
    res.status(201).json({ datos: ComprobanteProveedorMapper.detalle(detalle) });
  },

  async crearNota(_req: Request, res: Response) {
    const dto: NotaCreditoAltaDto = res.locals.validado.body;
    res.status(201).json({ datos: ComprobanteProveedorMapper.detalle(await service.crearNota(dto)) });
  },

  async anular(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ComprobanteProveedorMapper.detalle(await service.anular(id)) });
  },

  async adjuntarArchivo(req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.status(201).json({ datos: ComprobanteProveedorMapper.detalle(await service.adjuntarArchivo(id, req.body)) });
  },

  async archivo(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const archivo = await service.archivo(id);
    // El comprobante se adjunta una sola vez y no se reemplaza
    res
      .set('Cache-Control', 'private, max-age=86400')
      .set('Content-Disposition', `attachment; filename="${archivo.nombre}"`)
      .type(archivo.tipo)
      .send(archivo.contenido);
  },
};
