import type { ToleranciaCompraDetalleDto } from './tolerancias-compra.dto';
import type { ToleranciaCompra } from './tolerancia-compra.entity';

export const ToleranciaCompraMapper = {
  detalle: (t: ToleranciaCompra): ToleranciaCompraDetalleDto => ({
    toleranciaPrecioPorcentaje: Number(t.toleranciaPrecioPorcentaje),
    toleranciaCantidadPorcentaje: Number(t.toleranciaCantidadPorcentaje),
    toleranciaTotalPorcentaje: Number(t.toleranciaTotalPorcentaje),
    fechaUltimaModificacion: t.fechaUltimaModificacion.toISOString(),
  }),
};
