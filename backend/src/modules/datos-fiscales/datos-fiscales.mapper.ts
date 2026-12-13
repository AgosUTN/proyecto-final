import { centavosAMonto } from '../../shared/dinero';
import type { DatosFiscalesDetalleDto } from './datos-fiscales.dto';
import type { DatosFiscales } from './datos-fiscales.entity';
import { estanCompletos } from './datos-fiscales.service';

export const DatosFiscalesMapper = {
  detalle: (d: DatosFiscales): DatosFiscalesDetalleDto => ({
    cuit: d.cuit ?? null,
    razonSocial: d.razonSocial ?? null,
    domicilioComercial: d.domicilioComercial ?? null,
    ingresosBrutos: d.ingresosBrutos ?? null,
    inicioActividades: d.inicioActividades ?? null,
    condicionIva: d.condicionIva as DatosFiscalesDetalleDto['condicionIva'],
    puntoVenta: d.puntoVenta,
    alicuotaIvaGeneral: d.alicuotaIvaGeneral,
    preciosIncluyenIva: d.preciosIncluyenIva,
    montoMaximoTicket: d.montoMaximoTicket == null ? null : centavosAMonto(d.montoMaximoTicket),
    montoIdentificacionConsumidorFinal: centavosAMonto(d.montoIdentificacionConsumidorFinal),
    completos: estanCompletos(d),
    fechaUltimaModificacion: d.fechaUltimaModificacion.toISOString(),
  }),
};
