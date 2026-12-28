import { atributosDe } from '@core/ventas/ticket';

/** «1 línea», «12 unidades». */
export function cantidad(n: number, singular: string, plural: string): string {
  return n === 1 ? `1 ${singular}` : `${n.toLocaleString('es-AR')} ${plural}`;
}

/** Cierra una oración con el nombre de un registro sin duplicar su punto final: «Cristalería del Sur S.A.». */
export function cierreDeOracion(texto: string): string {
  return texto.endsWith('.') ? texto : `${texto}.`;
}

/** Producto y atributos de una variante: «Copa de vino · Ámbar · 350 ml». */
export function nombreVariante(v: {
  producto: string;
  color: string | null;
  material: string | null;
  tamanio: string | null;
}): string {
  const atributos = atributosDe(v);
  return atributos ? `${v.producto} · ${atributos}` : v.producto;
}
