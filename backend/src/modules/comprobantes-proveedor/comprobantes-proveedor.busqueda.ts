import type { FilterQuery } from '@mikro-orm/mysql';
import { escaparLike } from '../../shared/http/paginacion';
import type { ComprobanteProveedor, LetraComprobanteProveedor } from './comprobante-proveedor.entity';

/** Denominación o número de un comprobante, como se escribe al buscarlo: «FA-A 0001-00001234», «1-1234» o «1234». */
const NUMERO_BUSCADO = /^(?:(?:FA|NC)-([ABC])\s+)?(?:(\d{1,5})-)?(\d{1,8})$/i;

/** Condiciones de la búsqueda libre: razón social del proveedor o número del comprobante. */
export function condicionDeBusqueda(q: string): FilterQuery<ComprobanteProveedor> {
  const partes = NUMERO_BUSCADO.exec(q);
  const porNumero = partes && {
    numero: Number(partes[3]),
    ...(partes[2] ? { puntoVenta: Number(partes[2]) } : {}),
    ...(partes[1] ? { letra: partes[1].toUpperCase() as LetraComprobanteProveedor } : {}),
  };
  return {
    $or: [{ proveedor: { razonSocial: { $like: `%${escaparLike(q)}%` } } }, ...(porNumero ? [porNumero] : [])],
  } as FilterQuery<ComprobanteProveedor>;
}
