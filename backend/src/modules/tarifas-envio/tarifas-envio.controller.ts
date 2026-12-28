import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { TarifaEnvioMapper } from './tarifas-envio.mapper';
import type {
  ConfiguracionEnvioEdicionDto,
  PropuestaEnvioQueryDto,
  TarifaEnvioEdicionDto,
  TarifaEnvioPaginaDto,
} from './tarifas-envio.schemas';
import { tarifasEnvioService as service } from './tarifas-envio.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: TarifaEnvioPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(TarifaEnvioMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: TarifaEnvioMapper.detalle(await service.obtener(id)) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: TarifaEnvioEdicionDto = res.locals.validado.body;
    res.json({ datos: TarifaEnvioMapper.detalle(await service.actualizar(id, dto)) });
  },

  async configuracion(_req: Request, res: Response) {
    res.json({ datos: TarifaEnvioMapper.configuracion(await service.configuracion()) });
  },

  async actualizarConfiguracion(_req: Request, res: Response) {
    const dto: ConfiguracionEnvioEdicionDto = res.locals.validado.body;
    res.json({ datos: TarifaEnvioMapper.configuracion(await service.actualizarConfiguracion(dto)) });
  },

  async propuesta(_req: Request, res: Response) {
    const query: PropuestaEnvioQueryDto = res.locals.validado.query;
    res.json({ datos: await service.propuesta(query) });
  },
};
