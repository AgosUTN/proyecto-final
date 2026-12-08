import { inflateSync } from 'node:zlib';

/** Texto de un PDF generado por el sistema: une los fragmentos de sus contenidos comprimidos. */
export function textoDelPdf(pdf: Buffer): string {
  const binario = pdf.toString('latin1');
  let texto = '';
  for (const inicio of binario.matchAll(/stream\r?\n/g)) {
    const desde = inicio.index + inicio[0].length;
    let contenido: string;
    try {
      contenido = inflateSync(pdf.subarray(desde, binario.indexOf('endstream', desde))).toString('latin1');
    } catch {
      continue; // No es un contenido comprimido
    }
    for (const fragmento of contenido.matchAll(/<([0-9a-fA-F]+)>/g)) {
      texto += Buffer.from(fragmento[1]!, 'hex').toString('latin1');
    }
  }
  return texto;
}

/** Indica si el PDF incluye una imagen, como el código QR de un comprobante autorizado. */
export function tieneImagen(pdf: Buffer): boolean {
  return /\/Subtype\s*\/Image/.test(pdf.toString('latin1'));
}
