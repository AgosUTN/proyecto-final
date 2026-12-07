import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { ClienteMayoristaMapper } from './clientes-mayoristas.mapper';
import type {
  ClienteMayoristaAltaDto,
  ClienteMayoristaEdicionDto,
  ClienteMayoristaPaginaDto,
  UsuarioDisponiblePaginaDto,
} from './clientes-mayoristas.schemas';
import { clientesMayoristasService as service } from './clientes-mayoristas.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: ClienteMayoristaPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(ClienteMayoristaMapper.fila) });
  },

  async usuariosDisponibles(_req: Request, res: Response) {
    const query: UsuarioDisponiblePaginaDto = res.locals.validado.query;
    const pagina = await service.usuariosDisponibles(query);
    res.json({ ...pagina, datos: pagina.datos.map(ClienteMayoristaMapper.usuarioDisponible) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ClienteMayoristaMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: ClienteMayoristaAltaDto = res.locals.validado.body;
    const cliente = await service.crear(dto);
    res.status(201).json({ datos: ClienteMayoristaMapper.detalle(cliente) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: ClienteMayoristaEdicionDto = res.locals.validado.body;
    res.json({ datos: ClienteMayoristaMapper.detalle(await service.actualizar(id, dto)) });
  },

  async eliminar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: { baja: await service.eliminar(id) } });
  },

  async reactivar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ClienteMayoristaMapper.detalle(await service.reactivar(id)) });
  },
};
