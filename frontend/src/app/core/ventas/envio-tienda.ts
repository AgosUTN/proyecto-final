import { Estado } from '@core/estados/estados';
import { NOMBRE_OPERADOR } from '@core/estados/nombres';
import { components } from '@core/http/generated/api';

/** Seguimiento de la entrega de una compra de la tienda online (decisiones de implementación, `ENVIO_TIENDANUBE`). */
export type SeguimientoCompraTienda = components['schemas']['SeguimientoCompraTiendanube'];
type Avisos = SeguimientoCompraTienda['avisos'];
type EntregaCompra = SeguimientoCompraTienda['entrega'];
type EstadoEnTienda = NonNullable<SeguimientoCompraTienda['estadoEnTienda']>;
type TipoAviso = NonNullable<SeguimientoCompraTienda['pendiente']>['tipo'];

/** Situación de los avisos de la compra a Tiendanube. */
export const ESTADO_AVISOS_TIENDA: Record<Avisos, Estado> = {
  SIN_AVISOS: { texto: 'Sin avisos', tono: 'neutro' },
  INFORMADO: { texto: 'Informado', tono: 'exito' },
  PENDIENTE: { texto: 'Pendiente de informar', tono: 'info' },
  NO_INFORMADO: { texto: 'No informado', tono: 'error' },
};

/** Paso de la entrega de una compra de la tienda: el estado de su pedido o el de su retiro en el local. */
export const ESTADO_ENTREGA_TIENDA: Record<EntregaCompra, Estado> = {
  POR_PREPARAR: { texto: 'Por preparar', tono: 'adv' },
  PREPARADO: { texto: 'Preparado', tono: 'info' },
  DESPACHADO: { texto: 'Despachado', tono: 'info' },
  NO_ENTREGADO: { texto: 'No entregado', tono: 'error' },
  ENTREGADO: { texto: 'Entregado', tono: 'exito' },
  LISTA_PARA_RETIRAR: { texto: 'Lista para retirar', tono: 'info' },
  RETIRADO: { texto: 'Retirado', tono: 'exito' },
};

/** Estado de las órdenes de envío de la compra en Tiendanube, como lo ve el comprador. */
export const NOMBRE_ESTADO_EN_TIENDA: Record<EstadoEnTienda, string> = {
  UNPACKED: 'Sin empaquetar',
  IN_PREPARATION: 'En preparación',
  PACKED: 'Empaquetada',
  DISPATCHED: 'Enviada',
  READY_FOR_PICKUP: 'Lista para retirar',
  DELIVERED: 'Entregada',
};

/** Hecho que informa cada aviso, para el aviso pendiente. */
const HECHO_DEL_AVISO: Record<TipoAviso, string> = {
  PREPARADO: 'Preparación',
  DESPACHADO: 'Despacho',
  SEGUIMIENTO: 'Código de seguimiento modificado',
  NO_ENTREGADO: 'Entrega no lograda',
  REINTENTO: 'Nuevo despacho',
  ENTREGADO: 'Entrega',
  LISTO_PARA_RETIRAR: 'Compra lista para retirar',
  RETIRADO: 'Retiro en el local',
};

/** Estado de la compra en Tiendanube; antes del primer aviso aceptado, el que tiene sin informar. */
export function estadoEnTienda(s: SeguimientoCompraTienda): string {
  return s.estadoEnTienda ? NOMBRE_ESTADO_EN_TIENDA[s.estadoEnTienda] : 'Sin empaquetar';
}

/**
 * Aviso pendiente de informar, con su motivo: «Despacho con el código 360002487351. Tiendanube no respondió. Se
 * reintenta automáticamente.». `null` si no hay ninguno.
 */
export function avisoPendiente(s: SeguimientoCompraTienda): string | null {
  const p = s.pendiente;
  if (!p) return null;
  const hecho = p.codigoSeguimiento
    ? `${HECHO_DEL_AVISO[p.tipo]} con el código ${p.codigoSeguimiento}.`
    : `${HECHO_DEL_AVISO[p.tipo]}.`;
  if (!s.motivo) return `${hecho} Se informa en la próxima sincronización.`;
  return `${hecho} ${s.motivo} Se reintenta automáticamente.`;
}

/** Entrega de una compra en el listado: «Despachado · Andreani», «Lista para retirar». */
export function entregaDeCompra(s: SeguimientoCompraTienda): string {
  const texto = ESTADO_ENTREGA_TIENDA[s.entrega].texto;
  const conOperador = s.entrega === 'DESPACHADO' || s.entrega === 'NO_ENTREGADO';
  return conOperador && s.operadorLogistico
    ? `${texto} · ${NOMBRE_OPERADOR[s.operadorLogistico]}`
    : texto;
}
