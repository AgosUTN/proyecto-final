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
export type PedidoDeVentaDto = components['schemas']['PedidoFila'];

/** Compra de la tienda online que registró la venta (contrato: `CompraTiendanube`). */
export type CompraTiendaDto = components['schemas']['CompraTiendanube'];
export type EstadoCompraTienda = CompraTiendaDto['estado'];
/** Resultado de importar las ventas de la tienda (contrato: `ResultadoImportacionTiendanube`). */
export type ResultadoImportacionDto = components['schemas']['ResultadoImportacionTiendanube'];
/** Vinculación de la tienda y estado de la sincronización, para la bajada de las ventas de la tienda. */
export type ConexionTiendanubeDto = components['schemas']['ConexionTiendanube'];
export type SincronizacionTiendanubeDto = components['schemas']['SincronizacionTiendanube'];

/** Edición de una venta (contrato: `VentaEdicion`). */
export type VentaEdicionDto = components['schemas']['VentaEdicion'];

/** Edición guardada, con los datos que modificó (contrato: `EdicionVenta`). */
export type EdicionDto = components['schemas']['EdicionVenta'];

/** Destinatario y dirección de una venta con envío (contrato: `EntregaAlta`). */
export type EntregaDto = components['schemas']['EntregaAlta'];

/** Variante con su stock y el precio vigente de su producto (contrato: `StockFila`). */
export type VarianteDto = components['schemas']['StockFila'];

export type MedioPagoDto = components['schemas']['MedioPagoFila'];
export type CanalVentaDto = components['schemas']['CanalVentaFila'];
export type DescuentoVigenteDto = components['schemas']['DescuentoVigente'];

/** Crédito y cuotas impagas de un cliente mayorista (contrato: `CuentaCorrienteMayorista`). */
export type CuentaCorrienteDto = components['schemas']['CuentaCorrienteMayorista'];

/** Lo que puede acreditarse de una venta con una nota de crédito (contrato: `AcreditacionDeVenta`). */
export type AcreditacionDto = components['schemas']['AcreditacionDeVenta'];
export type NotaCreditoAltaDto = components['schemas']['NotaCreditoAlta'];
export type MotivoNota = NotaCreditoAltaDto['motivo'];
export type FormaReintegro = AcreditacionDto['formasReintegro'][number];

/** Compra de la tienda online con un problema, con lo que se necesita para registrarla como venta. */
export type CompraParaCompletarDto = components['schemas']['CompraTiendanubeParaCompletar'];
export type CompraCompletarDto = components['schemas']['CompraTiendanubeCompletar'];
