import { components } from '@core/http/generated/api';

/** Fila del historial de ventas (contrato: `VentaFila`). */
export type VentaFilaDto = components['schemas']['VentaFila'];

/** Venta con sus líneas, cuotas y comprobantes (contrato: `VentaDetalle`). */
export type VentaDetalleDto = components['schemas']['VentaDetalle'];

export type LineaVentaDto = components['schemas']['LineaVenta'];
export type CuotaDto = components['schemas']['Cuota'];
export type ComprobanteDeVentaDto = components['schemas']['ComprobanteDeVenta'];

/** Comprobante emitido (contrato: `ComprobanteFila`). */
export type ComprobanteDto = components['schemas']['ComprobanteFila'];
