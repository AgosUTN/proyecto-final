import { components } from '@core/http/generated/api';

/** Fila del historial de ventas (contrato: `VentaFila`). */
export type VentaFilaDto = components['schemas']['VentaFila'];

/** Venta con sus líneas, cuotas y comprobantes (contrato: `VentaDetalle`). */
export type VentaDetalleDto = components['schemas']['VentaDetalle'];

export type LineaVentaDto = components['schemas']['LineaVenta'];
export type CuotaDto = components['schemas']['Cuota'];
export type ComprobanteDeVentaDto = components['schemas']['ComprobanteDeVenta'];

/** Datos del comprador de una venta (contrato: `ReceptorVenta`). */
export type ReceptorDto = components['schemas']['ReceptorVenta'];

/** Datos fiscales del negocio (contrato: `DatosFiscalesDetalle`). */
export type DatosFiscalesDto = components['schemas']['DatosFiscalesDetalle'];

/** Comprobante emitido (contrato: `ComprobanteFila`). */
export type ComprobanteDto = components['schemas']['ComprobanteFila'];
