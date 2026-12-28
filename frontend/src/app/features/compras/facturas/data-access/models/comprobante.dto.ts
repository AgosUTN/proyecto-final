import { components } from '@core/http/generated/api';

/** Fila del listado de facturas y notas de crédito (contrato: `ComprobanteProveedorFila`). */
export type ComprobanteFilaDto = components['schemas']['ComprobanteProveedorFila'];
/** Comprobante con sus líneas, su imputación y sus compromisos (contrato: `ComprobanteProveedorDetalle`). */
export type ComprobanteDetalleDto = components['schemas']['ComprobanteProveedorDetalle'];
/** Línea de un comprobante guardado (contrato: `LineaComprobanteProveedor`). */
export type LineaComprobanteDto = components['schemas']['LineaComprobanteProveedor'];
/** Registro de una factura (contrato: `FacturaProveedorAlta`). */
export type FacturaAltaDto = components['schemas']['FacturaProveedorAlta'];
/** Registro de una nota de crédito (contrato: `NotaCreditoProveedorAlta`). */
export type NotaCreditoAltaDto = components['schemas']['NotaCreditoProveedorAlta'];

/** Lo que el alta propone según el proveedor (contrato: `PropuestaFacturaProveedor`). */
export type PropuestaDto = components['schemas']['PropuestaFacturaProveedor'];
/** Orden con líneas por facturar (contrato: `OrdenPorFacturar`). */
export type OrdenPorFacturarDto = components['schemas']['OrdenPorFacturar'];
/** Remito con mercadería sin factura (contrato: `RemitoPorFacturar`). */
export type RemitoPorFacturarDto = components['schemas']['RemitoPorFacturar'];
/** Orden de los ítems de un remito, con la condición de pago que copia la factura (contrato: `OrdenDeFacturaProveedor`). */
export type OrdenDeFacturaDto = components['schemas']['OrdenDeFacturaProveedor'];
/** Línea por facturar de una orden o de un remito (contrato: `LineaPorFacturar`). */
export type LineaPorFacturarDto = components['schemas']['LineaPorFacturar'];
/** Incidencia de un remito que espera su nota de crédito (contrato: `IncidenciaPorAcreditar`). */
export type IncidenciaPorAcreditarDto = components['schemas']['IncidenciaPorAcreditar'];
/** Compromiso de pago que generó la factura (contrato: `CompromisoPagoFila`). */
export type CompromisoDto = components['schemas']['CompromisoPagoFila'];

export type TipoComprobante = ComprobanteFilaDto['tipo'];
export type EstadoComprobante = ComprobanteFilaDto['estado'];
export type Letra = ComprobanteDetalleDto['letra'];

/** Proveedor del comprobante (contrato: `ProveedorFila`). */
export type ProveedorOpcionDto = components['schemas']['ProveedorFila'];
export type ProveedorReferencia = Pick<ProveedorOpcionDto, 'id' | 'razonSocial'> &
  Partial<ProveedorOpcionDto>;
/** Condición de pago activa (contrato: `CondicionPagoFila`). */
export type CondicionPagoDto = components['schemas']['CondicionPagoFila'];
/** Variante de un producto del proveedor (contrato: `VarianteElegibleOrdenCompra`). */
export type VarianteElegibleDto = components['schemas']['VarianteElegibleOrdenCompra'];
