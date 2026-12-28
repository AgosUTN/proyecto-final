import { atributosDe } from '@core/ventas/ticket';

/** «1 línea», «12 unidades». */
export function cantidad(n: number, singular: string, plural: string): string {
  return n === 1 ? `1 ${singular}` : `${n.toLocaleString('es-AR')} ${plural}`;
}

/** Frecuencia en texto: «cada minuto», «cada 5 minutos», «cada hora», «cada 4 horas», «una vez por día». */
export function textoFrecuencia(minutos: number): string {
  if (minutos === 1) return 'cada minuto';
  if (minutos === 60) return 'cada hora';
  if (minutos === 1440) return 'una vez por día';
  if (minutos % 60 === 0) return `cada ${minutos / 60} horas`;
  return `cada ${minutos} minutos`;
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
