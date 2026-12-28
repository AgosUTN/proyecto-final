import { components } from '@core/http/generated/api';

/** Fila del listado de recepciones (contrato: `RecepcionFila`). */
export type RecepcionFilaDto = components['schemas']['RecepcionFila'];
/** Recepción con sus órdenes, sus líneas y los movimientos de stock que generó (contrato: `RecepcionDetalle`). */
export type RecepcionDetalleDto = components['schemas']['RecepcionDetalle'];
/** Línea guardada, con su incidencia y su resolución (contrato: `LineaRecepcion`). */
export type LineaRecepcionDto = components['schemas']['LineaRecepcion'];
/** Registro de un remito en una sola operación (contrato: `RecepcionAlta`). */
export type RecepcionAltaDto = components['schemas']['RecepcionAlta'];

/** Orden que puede recibir un remito, con lo que admite cada línea (contrato: `OrdenPorRecibir`). */
export type OrdenPorRecibirDto = components['schemas']['OrdenPorRecibir'];
/** Línea de una orden por recibir: lo pendiente y el máximo según la tolerancia (contrato: `LineaPorRecibir`). */
export type LineaPorRecibirDto = components['schemas']['LineaPorRecibir'];
/** Orden del selector: una fila de la búsqueda o lo que informa la recepción guardada (id y número). */
export type OrdenReferencia = Pick<OrdenPorRecibirDto, 'id' | 'numeroOrden'> &
  Partial<OrdenPorRecibirDto>;

/** Factura de bienes que llegó antes que su remito y todavía lo espera (contrato: `FacturaPorRecibir`). */
export type FacturaPorRecibirDto = components['schemas']['FacturaPorRecibir'];
/** Factura o nota de crédito que nombra la recepción guardada (contrato: `ComprobanteProveedorReferencia`). */
export type ComprobanteReferenciaDto = components['schemas']['ComprobanteProveedorReferencia'];

/** Línea de la bandeja de incidencias (contrato: `IncidenciaRecepcion`). */
export type IncidenciaDto = components['schemas']['IncidenciaRecepcion'];
/** Resolución de una incidencia (contrato: `ResolucionIncidencia`). */
export type ResolucionDto = components['schemas']['ResolucionIncidencia'];

export type EstadoProducto = LineaRecepcionDto['estadoProducto'];
export type Resolucion = ResolucionDto['resolucion'];

/** Proveedor de la recepción: la búsqueda del selector (contrato: `ProveedorFila`). */
export type ProveedorOpcionDto = components['schemas']['ProveedorFila'];
/** Proveedor del selector: una fila de la búsqueda o lo que informa la recepción guardada (id y razón social). */
export type ProveedorReferencia = Pick<ProveedorOpcionDto, 'id' | 'razonSocial'> &
  Partial<ProveedorOpcionDto>;
/** Variante de un bien del proveedor (contrato: `VarianteElegibleOrdenCompra`). */
export type VarianteProveedorDto = components['schemas']['VarianteElegibleOrdenCompra'];
/** Lo que nombra a la variante de una línea. */
export type VarianteDeLinea = Pick<
  LineaPorRecibirDto,
  'varianteId' | 'codigoSku' | 'producto' | 'color' | 'material' | 'tamanio'
>;
