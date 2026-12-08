/** Tiempo máximo de espera de una respuesta de ARCA, en milisegundos. */
const ESPERA_MAXIMA = 15_000;

const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const CARACTERES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Texto listo para ir dentro de un elemento XML. */
export function escaparXml(texto: string | number): string {
  return String(texto).replace(/[&<>"']/g, (caracter) => ENTIDADES[caracter] ?? caracter);
}

/** Texto de un elemento XML, con sus entidades resueltas. */
export function desescaparXml(texto: string): string {
  return texto.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (_, nombre: string) => {
    if (nombre.startsWith('#x')) return String.fromCodePoint(parseInt(nombre.slice(2), 16));
    if (nombre.startsWith('#')) return String.fromCodePoint(Number(nombre.slice(1)));
    return CARACTERES[nombre] ?? '';
  });
}

const patronDe = (nombre: string, banderas: string) =>
  new RegExp(`<(?:[\\w.-]+:)?${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${nombre}>`, banderas);

/** Contenido del primer elemento con ese nombre, sin interpretar; `null` si no está o está vacío. */
export function elemento(xml: string, nombre: string): string | null {
  return patronDe(nombre, '').exec(xml)?.[1] ?? null;
}

/** Contenido de todos los elementos con ese nombre. */
export function elementos(xml: string, nombre: string): string[] {
  return [...xml.matchAll(patronDe(nombre, 'g'))].map((coincidencia) => coincidencia[1] ?? '');
}

/** Texto del primer elemento con ese nombre; `null` si no está. */
export function textoDe(xml: string, nombre: string): string | null {
  const contenido = elemento(xml, nombre);
  return contenido === null ? null : desescaparXml(contenido).trim();
}

/**
 * Envía un mensaje SOAP 1.1 y devuelve el XML de la respuesta. Falla si ARCA no responde a tiempo o responde con un
 * error del protocolo (`Fault`), cuyo texto lleva el error.
 */
export async function llamarSoap(url: string, accion: string, cuerpo: string, espera = ESPERA_MAXIMA): Promise<string> {
  const sobre =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
    `<soap:Body>${cuerpo}</soap:Body></soap:Envelope>`;
  const respuesta = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${accion}"` },
    body: sobre,
    signal: AbortSignal.timeout(espera),
  });
  const xml = await respuesta.text();
  const falla = elemento(xml, 'Fault');
  if (falla !== null) {
    throw new Error(`ARCA informó un error: ${textoDe(falla, 'faultstring') ?? `respuesta ${respuesta.status}`}`);
  }
  if (!respuesta.ok) throw new Error(`ARCA respondió ${respuesta.status}.`);
  return xml;
}
