/** Tamaño máximo de cada foto (decisión del equipo). */
export const FOTO_TAMANIO_MAXIMO = 5 * 1024 * 1024;

/** Fotos por variante como máximo (decisión del equipo). */
export const FOTOS_POR_VARIANTE = 10;

/** Formatos aceptados, por su tipo MIME (decisión del equipo). */
export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type TipoFoto = (typeof TIPOS_FOTO)[number];

/**
 * Tipo real de la imagen según sus primeros bytes, sin confiar en el tipo que declara el navegador ni en la extensión.
 * `null` si no es JPG, PNG ni WebP.
 */
export function tipoDeImagen(contenido: Buffer): TipoFoto | null {
  if (contenido.length >= 3 && contenido[0] === 0xff && contenido[1] === 0xd8 && contenido[2] === 0xff) {
    return 'image/jpeg';
  }
  if (contenido.length >= 8 && contenido.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (
    contenido.length >= 12 &&
    contenido.subarray(0, 4).toString('latin1') === 'RIFF' &&
    contenido.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}
