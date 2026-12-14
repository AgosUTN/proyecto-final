import type { Request, Response } from 'express';
import { permisosDeRol } from '../../shared/auth/permisos';
import type { IdParamsDto } from '../../shared/http/validar';
import { ReciboMapper } from '../recibos/recibos.mapper';
import { ventasEdicionService as edicion } from './ventas-edicion.service';
import { ventasMayoristasService as mayoristas } from './ventas-mayoristas.service';
import { mapearCuentaCorriente, VentaMapper } from './ventas.mapper';
import type {
  CambioMedioPagoDto,
  CobroCuotaDto,
  CuotaParamsDto,
  DescuentoVigenteQueryDto,
  VentaAltaDto,
  VentaEdicionDto,
  VendedorPaginaDto,
  VentaMayoristaAltaDto,
  VentaPaginaDto,
} from './ventas.schemas';
import { ventasService as service } from './ventas.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: VentaPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(VentaMapper.fila) });
  },

  async vendedores(_req: Request, res: Response) {
    const query: VendedorPaginaDto = res.locals.validado.query;
    const pagina = await service.vendedores(query);
    res.json({ ...pagina, datos: pagina.datos.map(VentaMapper.vendedor) });
  },

  async descuentoVigente(_req: Request, res: Response) {
    const query: DescuentoVigenteQueryDto = res.locals.validado.query;
    const descuento = await service.descuentoVigente(query);
    res.json({ datos: VentaMapper.descuentoVigente(query, descuento) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: await VentaMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: VentaAltaDto = res.locals.validado.body;
    res.status(201).json({ datos: await VentaMapper.detalle(await service.registrar(dto)) });
  },

  async editar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: VentaEdicionDto = res.locals.validado.body;
    const permisos = permisosDeRol(res.locals.usuario.rol);
    const venta = await edicion.editar(id, dto, {
      administraMayoristas: permisos.includes('mayoristas:administrar'),
    });
    res.json({ datos: await VentaMapper.detalle(venta) });
  },

  async confirmarCobro(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: await VentaMapper.detalle(await service.confirmarCobro(id)) });
  },

  async cancelarCobro(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: await VentaMapper.detalle(await service.cancelarCobro(id)) });
  },

  async cancelar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const permisos = permisosDeRol(res.locals.usuario.rol);
    const venta = await service.cancelar(id, { cancelaVentasCobradas: permisos.includes('ventas:cancelar') });
    res.json({ datos: await VentaMapper.detalle(venta) });
  },

  async cambiarMedioPago(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: CambioMedioPagoDto = res.locals.validado.body;
    res.json({ datos: await VentaMapper.detalle(await service.cambiarMedioPago(id, dto)) });
  },

  async crearMayorista(_req: Request, res: Response) {
    const dto: VentaMayoristaAltaDto = res.locals.validado.body;
    res.status(201).json({ datos: await VentaMapper.detalle(await mayoristas.registrar(dto)) });
  },

  async cuentaCorriente(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: mapearCuentaCorriente(await mayoristas.cuentaCorriente(id)) });
  },

  async cobrarCuota(_req: Request, res: Response) {
    const { id, cuotaId }: CuotaParamsDto = res.locals.validado.params;
    const dto: CobroCuotaDto = res.locals.validado.body;
    const { venta, recibo } = await mayoristas.cobrarCuota(id, cuotaId, dto);
    res.json({ datos: { ...(await VentaMapper.detalle(venta)), recibo: ReciboMapper.fila(recibo) } });
  },
};
