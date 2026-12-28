import { LetraComprobante, TipoComprobante } from './comprobante.entity';

/** Número completo de un comprobante: punto de venta con cinco dígitos y número con ocho, `00001-00000012`. */
export function numeroDeComprobante(puntoVenta: number, numero: number): string {
  return `${String(puntoVenta).padStart(5, '0')}-${String(numero).padStart(8, '0')}`;
}

const NOMBRE_TIPO: Record<TipoComprobante, string> = {
  [TipoComprobante.FACTURA]: 'Factura',
  [TipoComprobante.NOTA_CREDITO]: 'Nota de crédito',
  [TipoComprobante.NOTA_DEBITO]: 'Nota de débito',
  [TipoComprobante.TICKET]: 'Ticket',
};

/** Denominación de un comprobante: «Factura B 00001-00000012», «Ticket 00001-00000340». */
export function denominacionDeComprobante(comprobante: {
  tipo: TipoComprobante;
  letra: LetraComprobante;
  puntoVenta: number;
  numero: number;
}): string {
  const letra = comprobante.letra === LetraComprobante.NO_APLICA ? '' : ` ${comprobante.letra}`;
  return `${NOMBRE_TIPO[comprobante.tipo]}${letra} ${numeroDeComprobante(comprobante.puntoVenta, comprobante.numero)}`;
}
