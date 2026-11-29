import type { CanalVenta } from './canal-venta.entity';
import type { CanalVentaDetalleDto, CanalVentaFilaDto } from './canales-venta.dto';

export const CanalVentaMapper = {
  fila: (c: CanalVenta): CanalVentaFilaDto => ({
    id: c.id,
    nombre: c.nombre,
    comisionPorcentaje: Number(c.comisionPorcentaje),
    esAutomatizado: c.esAutomatizado,
    requiereEnvio: c.requiereEnvio,
  }),
  detalle: (c: CanalVenta): CanalVentaDetalleDto => ({
    ...CanalVentaMapper.fila(c),
    fechaUltimaModificacion: c.fechaUltimaModificacion.toISOString(),
  }),
};
