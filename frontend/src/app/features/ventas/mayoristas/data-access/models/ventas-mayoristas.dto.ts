import { components } from '@core/http/generated/api';

/** Situación de un cliente frente a su crédito, con sus cuotas impagas (contrato: `CuentaCorrienteMayorista`). */
export type CuentaCorrienteDto = components['schemas']['CuentaCorrienteMayorista'];

/** Cuota impaga de un cliente, con su venta (contrato: `CuotaPendiente`). */
export type CuotaPendienteDto = components['schemas']['CuotaPendiente'];

/** Datos del cobro de una cuota (contrato: `CuotaCobro`). */
export type CuotaCobroDto = components['schemas']['CuotaCobro'];

/** Venta con el recibo del cobro que se registró (contrato: `CuotaCobrada`). */
export type CuotaCobradaDto = components['schemas']['CuotaCobrada'];

/** Recibo del cobro de una cuota (contrato: `ReciboFila`). */
export type ReciboDto = components['schemas']['ReciboFila'];

/** Venta del listado (contrato: `VentaFila`). */
export type VentaFilaDto = components['schemas']['VentaFila'];

/** Venta con sus líneas, cuotas y comprobantes (contrato: `VentaDetalle`). */
export type VentaDetalleDto = components['schemas']['VentaDetalle'];

/** Alta de una venta a un cliente mayorista (contrato: `VentaMayoristaAlta`). */
export type VentaMayoristaAltaDto = components['schemas']['VentaMayoristaAlta'];

/** Variante con su stock y el precio vigente de su producto (contrato: `StockFila`). */
export type VarianteDto = components['schemas']['StockFila'];

/** Medio de pago del catálogo (contrato: `MedioPagoFila`). */
export type MedioPagoDto = components['schemas']['MedioPagoFila'];

/** Datos fiscales del negocio (contrato: `DatosFiscalesDetalle`). */
export type DatosFiscalesDto = components['schemas']['DatosFiscalesDetalle'];
