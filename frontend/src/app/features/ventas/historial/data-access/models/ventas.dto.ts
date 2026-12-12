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

/** Usuario que registró al menos una venta, para el filtro del historial (contrato: `Vendedor`). */
export type VendedorDto = components['schemas']['Vendedor'];

/** Movimiento de stock que originó una venta (contrato: `MovimientoStockFila`). */
export type MovimientoDeVentaDto = components['schemas']['MovimientoStockFila'];

/** Compra de la tienda online que registró la venta (contrato: `CompraTiendanube`). */
export type CompraTiendaDto = components['schemas']['CompraTiendanube'];
