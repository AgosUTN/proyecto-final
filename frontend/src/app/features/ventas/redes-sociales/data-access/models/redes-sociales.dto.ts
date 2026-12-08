import { components } from '@core/http/generated/api';

/** Variante con su stock y el precio vigente de su producto (contrato: `StockFila`). */
export type VarianteDto = components['schemas']['StockFila'];

/** Alta de una venta (contrato: `VentaAlta`). */
export type VentaAltaDto = components['schemas']['VentaAlta'];

/** Destinatario y dirección de entrega de una venta con envío (contrato: `EntregaAlta`). */
export type EntregaDto = components['schemas']['EntregaAlta'];

/** Datos del comprador para la factura. */
export type ReceptorDto = NonNullable<VentaAltaDto['receptor']>;

/** Venta con sus líneas, cuotas y comprobantes (contrato: `VentaDetalle`). */
export type VentaDto = components['schemas']['VentaDetalle'];

/** Comprobante emitido (contrato: `ComprobanteFila`). */
export type ComprobanteDto = components['schemas']['ComprobanteFila'];

/** Medio de pago del catálogo (contrato: `MedioPagoFila`). */
export type MedioPagoDto = components['schemas']['MedioPagoFila'];

/** Canal de venta del catálogo (contrato: `CanalVentaFila`). */
export type CanalVentaDto = components['schemas']['CanalVentaFila'];

/** Datos fiscales del negocio (contrato: `DatosFiscalesDetalle`). */
export type DatosFiscalesDto = components['schemas']['DatosFiscalesDetalle'];

/** Promoción vigente para una variante y una cantidad (contrato: `DescuentoVigente`). */
export type DescuentoVigenteDto = components['schemas']['DescuentoVigente'];
