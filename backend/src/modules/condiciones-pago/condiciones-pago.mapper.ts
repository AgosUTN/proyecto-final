import type { CondicionPago } from './condicion-pago.entity';
import type { CondicionPagoDetalleDto, CondicionPagoFilaDto } from './condiciones-pago.dto';

export const CondicionPagoMapper = {
  fila: (c: CondicionPago): CondicionPagoFilaDto => ({
    id: c.id,
    nombre: c.nombre,
    cantidadCuotas: c.cantidadCuotas,
    diasPrimeraCuota: c.diasPrimeraCuota,
    diasEntreCuotas: c.diasEntreCuotas,
    activo: c.activo,
  }),
  detalle: (c: CondicionPago): CondicionPagoDetalleDto => ({
    ...CondicionPagoMapper.fila(c),
    fechaUltimaModificacion: c.fechaUltimaModificacion.toISOString(),
  }),
};
