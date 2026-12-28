import type { Request, Response } from 'express';
import { permisosDeRol } from '../../shared/auth/permisos';
import type { IdParamsDto } from '../../shared/http/validar';
import type { OrdenPorRecibirPaginaDto } from '../ordenes-compra/ordenes-compra.schemas';
import { VarianteElegibleMapper } from '../ordenes-compra/ordenes-compra.mapper';
import { FacturaPorRecibirMapper, IncidenciaMapper, OrdenPorRecibirMapper, RecepcionMapper } from './recepciones.mapper';
import type {
  FacturaPorRecibirPaginaDto,
  IncidenciaPaginaDto,
  LineaParamsDto,
  RecepcionAltaDto,
  RecepcionPaginaDto,
  ResolucionDto,
  VarianteRecepcionPaginaDto,
} from './recepciones.schemas';
import { recepcionesService as service } from './recepciones.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: RecepcionPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(RecepcionMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: RecepcionMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: RecepcionAltaDto = res.locals.validado.body;
    // Registrar sin orden y aprobar una tolerancia superada dependen de los permisos de quien recibe
    const permisos = permisosDeRol(res.locals.usuario.rol);
    res.status(201).json({ datos: RecepcionMapper.detalle(await service.crear(dto, permisos)) });
  },

  async ordenesPorRecibir(_req: Request, res: Response) {
    const query: OrdenPorRecibirPaginaDto = res.locals.validado.query;
    const pagina = await service.ordenesPorRecibir(query);
    res.json({ ...pagina, datos: pagina.datos.map(OrdenPorRecibirMapper.fila) });
  },

  async facturasPorRecibir(_req: Request, res: Response) {
    const query: FacturaPorRecibirPaginaDto = res.locals.validado.query;
    const pagina = await service.facturasPorRecibir(query);
    res.json({ ...pagina, datos: pagina.datos.map(FacturaPorRecibirMapper.fila) });
  },

  async variantes(_req: Request, res: Response) {
    const query: VarianteRecepcionPaginaDto = res.locals.validado.query;
    const pagina = await service.variantes(query);
    res.json({ ...pagina, datos: pagina.datos.map(VarianteElegibleMapper.fila) });
  },

  async incidencias(_req: Request, res: Response) {
    const query: IncidenciaPaginaDto = res.locals.validado.query;
    const pagina = await service.incidencias(query);
    res.json({ ...pagina, datos: pagina.datos.map(IncidenciaMapper.fila) });
  },

  async resolver(_req: Request, res: Response) {
    const { lineaId }: LineaParamsDto = res.locals.validado.params;
    const dto: ResolucionDto = res.locals.validado.body;
    res.json({ datos: RecepcionMapper.detalle(await service.resolver(lineaId, dto)) });
  },

  async adjuntarRemito(req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.status(201).json({ datos: RecepcionMapper.detalle(await service.adjuntarRemito(id, req.body)) });
  },

  async archivoRemito(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const archivo = await service.archivoRemito(id);
    // El remito se adjunta una sola vez y no se reemplaza
    res
      .set('Cache-Control', 'private, max-age=86400')
      .set('Content-Disposition', `attachment; filename="${archivo.nombre}"`)
      .type(archivo.tipo)
      .send(archivo.contenido);
  },
};
