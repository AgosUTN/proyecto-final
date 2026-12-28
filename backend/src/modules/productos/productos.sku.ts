/** Atributos de una variante que forman su SKU (RNS-STK-07). */
export interface AtributosVariante {
  color?: string | null;
  material?: string | null;
  tamanio?: string | null;
}

/** Mayúsculas, sin tildes ni signos: `Ámbar claro` → `AMBARCLARO`. La ñ pasa a N. */
function normalizar(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** RNS-STK-12 y 13: las primeras tres letras del valor, en mayúsculas. `null` si no hay valor. */
export function codigoAtributo(valor: string | null | undefined): string | null {
  const normalizado = normalizar(valor ?? '');
  return normalizado ? normalizado.slice(0, 3) : null;
}

/**
 * RNS-STK-14: si el producto mide su tamaño por capacidad, el código es el número del tamaño (`250 ml` → `250`,
 * `1,5 L` → `1.5`); si no, las primeras tres letras. `undefined` cuando debería ser una capacidad y no tiene número.
 */
export function codigoTamanio(valor: string | null | undefined, porCapacidad: boolean): string | null | undefined {
  if (!valor?.trim()) return null;
  if (!porCapacidad) return codigoAtributo(valor);
  const numero = /\d+(?:[.,]\d+)?/.exec(valor)?.[0];
  return numero ? numero.replace(',', '.') : undefined;
}

/**
 * RNS-STK-11: SKU de una variante, `CODIGO-COLOR-MATERIAL-TAMAÑO`, omitiendo los atributos vacíos. `null` si el tamaño
 * debería ser una capacidad y no tiene número.
 */
export function generarSku(codigoInterno: string, atributos: AtributosVariante, porCapacidad: boolean): string | null {
  const tamanio = codigoTamanio(atributos.tamanio, porCapacidad);
  if (tamanio === undefined) return null;
  return [codigoInterno, codigoAtributo(atributos.color), codigoAtributo(atributos.material), tamanio]
    .filter((parte): parte is string => !!parte)
    .join('-');
}

/** Clave de la combinación de atributos, sin distinguir mayúsculas, tildes ni espacios (CUU9.4, camino 1.a). */
export function claveCombinacion(atributos: AtributosVariante): string {
  return [atributos.color, atributos.material, atributos.tamanio].map((valor) => normalizar(valor ?? '')).join('|');
}
