import { NOMBRE_METODO_PAGO } from '@core/estados/nombres';
import { MetodoPagoProveedor } from './models/proveedor-detalle.dto';
import { ProveedorFilaDto } from './models/proveedor-fila.dto';

export type CondicionTributaria = ProveedorFilaDto['condicionTributaria'];

/** Textos de la condición tributaria, en el orden en que se ofrecen en el filtro y en el formulario. */
export const TEXTOS_CONDICION_TRIBUTARIA: Record<CondicionTributaria, string> = {
  IVA: 'Responsable inscripto',
  MONOTRIBUTO: 'Monotributo',
  EXENTO: 'Exento',
};

export const OPCIONES_CONDICION_TRIBUTARIA = Object.entries(TEXTOS_CONDICION_TRIBUTARIA) as [
  CondicionTributaria,
  string,
][];

export const OPCIONES_METODO_PAGO = Object.entries(NOMBRE_METODO_PAGO) as [
  MetodoPagoProveedor,
  string,
][];

/** Plazo de entrega: cero indica entrega inmediata (decisiones de implementación, PROVEEDOR). */
export function textoDePlazo(dias: number): string {
  if (dias === 0) return 'Inmediato';
  return dias === 1 ? '1 día' : `${dias} días`;
}
