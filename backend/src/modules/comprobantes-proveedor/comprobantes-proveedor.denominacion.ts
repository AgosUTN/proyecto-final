import { TipoComprobanteProveedor, type ComprobanteProveedor } from './comprobante-proveedor.entity';

const PREFIJO: Record<TipoComprobanteProveedor, string> = {
  [TipoComprobanteProveedor.FACTURA]: 'FA',
  [TipoComprobanteProveedor.NOTA_CREDITO]: 'NC',
};

/** Denominación de un comprobante: «FA-A 0001-00001234» (decisiones de implementación, COMPROBANTE_PROVEEDOR). */
export function denominacionDe(
  comprobante: Pick<ComprobanteProveedor, 'tipo' | 'letra' | 'puntoVenta' | 'numero'>,
): string {
  const puntoVenta = String(comprobante.puntoVenta).padStart(4, '0');
  return `${PREFIJO[comprobante.tipo]}-${comprobante.letra} ${puntoVenta}-${String(comprobante.numero).padStart(8, '0')}`;
}
