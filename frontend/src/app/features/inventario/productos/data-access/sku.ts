/**
 * Vista previa del SKU de una variante, con las mismas reglas que aplica el backend (RNS-STK-11 a 14). Solo informa:
 * el SKU definitivo lo genera el sistema al guardar.
 */
export interface AtributosVariante {
  color?: string | null;
  material?: string | null;
  tamanio?: string | null;
}

/** Mayúsculas, sin tildes ni signos: `Ámbar claro` → `AMBARCLARO`. */
function normalizar(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** RNS-STK-12/13: las primeras tres letras del valor. `null` sin valor. */
export function codigoAtributo(valor: string | null | undefined): string | null {
  const normalizado = normalizar(valor ?? '');
  return normalizado ? normalizado.slice(0, 3) : null;
}

/**
 * RNS-STK-14: con tamaño por capacidad, el número del tamaño (`1,5 L` → `1.5`); si no, las tres primeras letras.
 * `undefined` cuando debería ser una capacidad y no tiene número.
 */
export function codigoTamanio(
  valor: string | null | undefined,
  porCapacidad: boolean,
): string | null | undefined {
  if (!valor?.trim()) return null;
  if (!porCapacidad) return codigoAtributo(valor);
  const numero = /\d+(?:[.,]\d+)?/.exec(valor)?.[0];
  return numero ? numero.replace(',', '.') : undefined;
}

/** SKU `CODIGO-COLOR-MATERIAL-TAMAÑO`, sin los atributos vacíos. `null` si el tamaño no es una capacidad válida. */
export function generarSku(
  codigoInterno: string,
  atributos: AtributosVariante,
  porCapacidad: boolean,
): string | null {
  const tamanio = codigoTamanio(atributos.tamanio, porCapacidad);
  if (tamanio === undefined) return null;
  return [
    codigoInterno.trim().toUpperCase(),
    codigoAtributo(atributos.color),
    codigoAtributo(atributos.material),
    tamanio,
  ]
    .filter((parte): parte is string => !!parte)
    .join('-');
}
