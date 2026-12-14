import { components } from '@core/http/generated/api';

type Venta = components['schemas']['VentaFila'];
type Comprobante = components['schemas']['ComprobanteFila'];
type Publicacion = components['schemas']['PublicacionTiendanube'];
type CompraTienda = components['schemas']['CompraTiendanube'];
type OrdenCompra = components['schemas']['OrdenCompraFila'];
type LineaRecepcion = components['schemas']['LineaRecepcion'];
type Pedido = components['schemas']['PedidoFila'];
type ComprobanteProveedor = components['schemas']['ComprobanteProveedorReferencia'];
type ImputacionLinea = components['schemas']['ImputacionLineaComprobante'];
type Compromiso = components['schemas']['CompromisoPagoFila'];
type Devolucion = components['schemas']['DevolucionFila'];

/** Familia de color de `<app-sello>` (design-system.md, «Color»): el color dice qué hacer con el registro. */
export type TonoEstado = 'exito' | 'adv' | 'error' | 'info' | 'neutro';

export interface Estado {
  texto: string;
  tono: TonoEstado;
}

/** Estados de una venta (RNS-VENTA-05). Completada: cobrada y con el stock descontado, falta su entrega. */
export const ESTADO_VENTA: Record<Venta['estado'], Estado> = {
  PENDIENTE: { texto: 'Pendiente de cobro', tono: 'adv' },
  COMPLETADA: { texto: 'Completada', tono: 'info' },
  ENTREGADA: { texto: 'Entregada', tono: 'exito' },
  CANCELADA: { texto: 'Cancelada', tono: 'neutro' },
  DEVOLUCION_PARCIAL: { texto: 'Devolución parcial', tono: 'adv' },
  DEVOLUCION_TOTAL: { texto: 'Devolución total', tono: 'neutro' },
};

/** Estado de facturación de una venta, independiente de su estado (decisiones de implementación, VENTA). */
export const ESTADO_FACTURACION: Record<Venta['estadoFacturacion'], Estado> = {
  FACTURADA: { texto: 'Facturada', tono: 'exito' },
  PENDIENTE_FACTURACION: { texto: 'Pendiente de facturación', tono: 'adv' },
  SIN_FACTURAR: { texto: 'Sin facturar', tono: 'neutro' },
};

/**
 * Estados de una orden de compra (decisiones de implementación, ORDEN_COMPRA). Enviada y parcialmente recibida esperan
 * remitos y facturas; la completada con faltante se cerró sin recibir todo lo pedido (RNS-OC-07).
 */
export const ESTADO_ORDEN_COMPRA: Record<OrdenCompra['estado'], Estado> = {
  ENVIADA: { texto: 'Enviada', tono: 'info' },
  PARCIALMENTE_RECIBIDA: { texto: 'Parcialmente recibida', tono: 'info' },
  COMPLETADA: { texto: 'Completada', tono: 'exito' },
  COMPLETADA_CON_FALTANTE: { texto: 'Completada con faltante', tono: 'adv' },
  CANCELADA: { texto: 'Cancelada', tono: 'neutro' },
};

/** Estado de los productos de una línea de recepción (RNS-REC-05): solo los conformes entran al stock al registrarla. */
export const ESTADO_PRODUCTO: Record<LineaRecepcion['estadoProducto'], Estado> = {
  CONFORME: { texto: 'Conforme', tono: 'exito' },
  DANADO: { texto: 'Dañado', tono: 'error' },
  INCORRECTO: { texto: 'Incorrecto', tono: 'error' },
};

/**
 * Estados de una factura o una nota de crédito de un proveedor (decisiones de implementación, COMPROBANTE_PROVEEDOR).
 * Pendiente espera un remito u otra factura; observada factura más de lo que puede llegar y requiere una nota de crédito
 * o su anulación; imputada ya generó sus compromisos de pago.
 */
export const ESTADO_COMPROBANTE_PROVEEDOR: Record<ComprobanteProveedor['estado'], Estado> = {
  PENDIENTE: { texto: 'Pendiente de imputación', tono: 'info' },
  OBSERVADO: { texto: 'Observada', tono: 'error' },
  IMPUTADO: { texto: 'Imputada', tono: 'exito' },
  ANULADO: { texto: 'Anulada', tono: 'neutro' },
};

/** Cómo cubren los remitos cada línea de una factura de proveedor. */
export const COBERTURA_LINEA: Record<ImputacionLinea['cobertura'], Estado> = {
  CUBIERTA: { texto: 'Cubierta', tono: 'exito' },
  ESPERA_REMITO: { texto: 'Espera un remito', tono: 'info' },
  ESPERA_FACTURA: { texto: 'Espera otra factura', tono: 'info' },
  EXCEDE: { texto: 'Excede', tono: 'error' },
};

/**
 * Estados de un compromiso de pago (decisiones de implementación, COMPROMISO_PAGO). Vencido y por vencer se infieren del
 * vencimiento: reemplazan a «Pendiente» y acompañan a «En reclamo», porque el reclamo no detiene la mora.
 */
export function estadosDeCompromiso(
  compromiso: Pick<Compromiso, 'estado' | 'vencido' | 'porVencer'>,
): Estado[] {
  if (compromiso.estado === 'PAGADO') return [{ texto: 'Pagado', tono: 'exito' }];
  const vencimiento: Estado[] = compromiso.vencido
    ? [{ texto: 'Vencido', tono: 'error' }]
    : compromiso.porVencer
      ? [{ texto: 'Por vencer', tono: 'adv' }]
      : [];
  if (compromiso.estado === 'EN_RECLAMO')
    return [{ texto: 'En reclamo', tono: 'adv' }, ...vencimiento];
  return vencimiento.length ? vencimiento : [{ texto: 'Pendiente', tono: 'info' }];
}

/**
 * Estados de un pedido (RNS-ENV-02). Pendiente de preparación y preparado esperan una acción del depósito; despachado
 * está en viaje; no entregado requiere un nuevo despacho o la cancelación de la venta.
 */
export const ESTADO_PEDIDO: Record<Pedido['estado'], Estado> = {
  PENDIENTE_PREPARACION: { texto: 'Pendiente de preparación', tono: 'adv' },
  PREPARADO: { texto: 'Preparado', tono: 'info' },
  DESPACHADO: { texto: 'Despachado', tono: 'info' },
  ENTREGADO: { texto: 'Entregado', tono: 'exito' },
  NO_ENTREGADO: { texto: 'No entregado', tono: 'error' },
  CANCELADO: { texto: 'Cancelado', tono: 'neutro' },
};

/**
 * Estados de una devolución (decisiones de implementación, DEVOLUCIÓN). Pendiente de aprobación espera la evaluación;
 * aprobada, la mercadería; recibida, el reintegro. Las rechazadas y la procesada no requieren acción.
 */
export const ESTADO_DEVOLUCION: Record<Devolucion['estado'], Estado> = {
  SOLICITADA: { texto: 'Solicitada', tono: 'adv' },
  PENDIENTE_APROBACION: { texto: 'Pendiente de aprobación', tono: 'adv' },
  APROBADA: { texto: 'Aprobada', tono: 'info' },
  RECHAZADA: { texto: 'Rechazada', tono: 'error' },
  RECIBIDA: { texto: 'Recibida', tono: 'info' },
  RECHAZADA_EN_RECEPCION: { texto: 'Rechazada en la recepción', tono: 'error' },
  PROCESADA: { texto: 'Procesada', tono: 'exito' },
};

/**
 * Autorización de un comprobante ante ARCA (RNS-CMP-06). Los tickets y las notas internas no la requieren (`null`). Una
 * factura o una nota sin autorización está pendiente: ARCA todavía no respondió o, si hay un motivo, la rechazó.
 */
export function estadoDeAutorizacion(
  tipo: Comprobante['tipoAutorizacion'],
  motivoRechazo: string | null = null,
): Estado {
  if (tipo === null) return { texto: 'No requiere autorización', tono: 'neutro' };
  if (tipo !== 'SIN_AUTORIZACION') return { texto: 'Autorizado por ARCA', tono: 'exito' };
  return motivoRechazo
    ? { texto: 'Rechazado por ARCA', tono: 'error' }
    : { texto: 'Pendiente de autorización', tono: 'adv' };
}

/** Compra de la tienda online importada como venta (decisiones de implementación, `COMPRA_TIENDANUBE`). */
export const ESTADO_COMPRA_TIENDA: Record<CompraTienda['estado'], Estado> = {
  PENDIENTE_PAGO: { texto: 'Pendiente de pago', tono: 'info' },
  PAGADA: { texto: 'Pagada', tono: 'exito' },
  CON_PROBLEMA: { texto: 'Con problema', tono: 'error' },
  CANCELADA: { texto: 'Cancelada', tono: 'neutro' },
  DESCARTADA: { texto: 'Descartada', tono: 'neutro' },
};

/**
 * Publicación de un producto en la tienda online (decisiones de implementación, `PUBLICACION_TIENDANUBE`). `null`: el
 * producto no está agregado a la integración.
 */
export const ESTADO_PUBLICACION: Record<NonNullable<Publicacion['estado']>, Estado> = {
  SIN_ENVIAR: { texto: 'Sin enviar', tono: 'neutro' },
  PUBLICANDO: { texto: 'Publicando', tono: 'info' },
  PUBLICADO: { texto: 'Publicado', tono: 'exito' },
  OCULTO: { texto: 'Oculto en la tienda', tono: 'neutro' },
  ERROR: { texto: 'Con error', tono: 'error' },
  DESVINCULADO: { texto: 'Desvinculado', tono: 'adv' },
};

/**
 * Estado de la publicación de un producto agregado a la integración. Uno publicado con cambios sin enviar está
 * «Pendiente de envío».
 */
export function estadoDePublicacion(
  estado: NonNullable<Publicacion['estado']>,
  pendiente = false,
): Estado {
  return pendiente && estado === 'PUBLICADO'
    ? { texto: 'Pendiente de envío', tono: 'info' }
    : ESTADO_PUBLICACION[estado];
}
