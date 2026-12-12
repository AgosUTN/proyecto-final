import { components } from '@core/http/generated/api';

type Venta = components['schemas']['VentaFila'];
type Comprobante = components['schemas']['ComprobanteFila'];
type Publicacion = components['schemas']['PublicacionTiendanube'];
type CompraTienda = components['schemas']['CompraTiendanube'];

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
