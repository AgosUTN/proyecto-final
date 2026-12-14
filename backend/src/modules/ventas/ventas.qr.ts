import QRCode from 'qrcode';

/** Código QR de un cobro, como imagen PNG en una URL de datos, para que la pantalla lo muestre sin generarlo. */
export function imagenDelCobro(contenido: string): Promise<string> {
  return QRCode.toDataURL(contenido, { errorCorrectionLevel: 'M', margin: 2, width: 320 });
}
