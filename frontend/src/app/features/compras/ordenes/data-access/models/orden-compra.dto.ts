import { components } from '@core/http/generated/api';

/** Fila del listado de órdenes de compra (contrato: `OrdenCompraFila`). */
export type OrdenCompraFilaDto = components['schemas']['OrdenCompraFila'];
/** Detalle de una orden, con la condición de pago copiada y sus líneas (contrato: `OrdenCompraDetalle`). */
export type OrdenCompraDetalleDto = components['schemas']['OrdenCompraDetalle'];
/** Línea de una orden guardada, con lo recibido, facturado y pendiente (contrato: `LineaOrdenCompra`). */
export type LineaOrdenCompraDto = components['schemas']['LineaOrdenCompra'];
/** Alta de una orden: al guardarse queda emitida (contrato: `OrdenCompraAlta`). */
export type OrdenCompraAltaDto = components['schemas']['OrdenCompraAlta'];
/** Motivo del cierre con faltante (contrato: `OrdenCompraCierreConFaltante`). */
export type CierreConFaltanteDto = components['schemas']['OrdenCompraCierreConFaltante'];
/** Variante que puede agregarse a la orden, con el costo vigente de su producto (contrato: `VarianteElegibleOrdenCompra`). */
export type VarianteElegibleDto = components['schemas']['VarianteElegibleOrdenCompra'];

/** Variante que se sugiere pedir a un proveedor, con su cantidad sugerida (contrato: `SugerenciaReposicion`). */
export type SugerenciaReposicionDto = components['schemas']['SugerenciaReposicion'];
/** Proveedor activo con variantes sugeridas (contrato: `ProveedorConSugerencias`). */
export type ProveedorConSugerenciasDto = components['schemas']['ProveedorConSugerencias'];

export type EstadoOrdenCompra = OrdenCompraFilaDto['estado'];
/** Tipo de las líneas: una orden es de bienes o de servicios. */
export type TipoOrdenCompra = OrdenCompraFilaDto['tipo'];

/** Proveedor de la orden: la búsqueda del selector (contrato: `ProveedorFila`). */
export type ProveedorOpcionDto = components['schemas']['ProveedorFila'];
/** Detalle del proveedor elegido: plazo, monto mínimo, tasa de mora y condición habitual (contrato: `ProveedorDetalle`). */
export type ProveedorDetalleDto = components['schemas']['ProveedorDetalle'];
/** Condición de pago activa que puede elegirse (contrato: `CondicionPagoFila`). */
export type CondicionPagoOpcionDto = components['schemas']['CondicionPagoFila'];

/** Proveedor del selector: una fila de la búsqueda o lo que informa la orden guardada (id y razón social). */
export type ProveedorReferencia = Pick<ProveedorOpcionDto, 'id' | 'razonSocial'> &
  Partial<ProveedorOpcionDto>;
/** Condición de pago del selector: una fila de la búsqueda o la habitual del proveedor (id y nombre). */
export type CondicionPagoReferencia = Pick<CondicionPagoOpcionDto, 'id' | 'nombre'> &
  Partial<CondicionPagoOpcionDto>;

/** Recepción de una orden (contrato: `RecepcionReferencia`). */
export type RecepcionDeOrdenDto = components['schemas']['RecepcionReferencia'];
/** Factura o nota de crédito de una orden (contrato: `ComprobanteProveedorReferencia`). */
export type ComprobanteDeOrdenDto = components['schemas']['ComprobanteProveedorReferencia'];
