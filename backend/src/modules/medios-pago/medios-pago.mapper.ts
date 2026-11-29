import type { MedioPago } from './medio-pago.entity';
import type { MedioPagoDetalleDto, MedioPagoFilaDto } from './medios-pago.dto';

export const MedioPagoMapper = {
  fila: (m: MedioPago): MedioPagoFilaDto => ({
    id: m.id,
    nombre: m.nombre,
    requiereProcesamiento: m.requiereProcesamiento,
    comisionPorcentaje: Number(m.comisionPorcentaje),
  }),
  detalle: (m: MedioPago): MedioPagoDetalleDto => ({
    ...MedioPagoMapper.fila(m),
    fechaUltimaModificacion: m.fechaUltimaModificacion.toISOString(),
  }),
};
