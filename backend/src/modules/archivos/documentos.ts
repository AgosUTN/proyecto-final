import { tipoDeImagen } from '../productos/productos.fotos';

/**
 * Documentos escaneados que se adjuntan a un registro: el remito de una recepción y el comprobante de un proveedor
 * (decisiones de implementación, RECEPCIÓN_MERCADERÍA y COMPROBANTE_PROVEEDOR). PDF o imagen, de hasta 10 MB.
 */
export const TIPOS_DOCUMENTO = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

/** Tamaño máximo de un documento adjunto. */
export const DOCUMENTO_TAMANIO_MAXIMO = 10 * 1024 * 1024;

const EXTENSIONES: Record<TipoDocumento, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Documento para descargar, con el nombre que informa la API. */
export interface DocumentoAdjunto {
  contenido: Buffer;
  tipo: string;
  nombre: string;
}

/** Tipo real del documento según sus primeros bytes, sin confiar en el que declara el navegador. */
export function tipoDeDocumento(contenido: unknown): TipoDocumento | null {
  if (!Buffer.isBuffer(contenido)) return null;
  if (contenido.length >= 5 && contenido.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return tipoDeImagen(contenido);
}

/** Extensión con la que se descarga un documento guardado. */
export function extensionDeDocumento(tipo: string): string {
  return EXTENSIONES[tipo as TipoDocumento] ?? 'bin';
}
