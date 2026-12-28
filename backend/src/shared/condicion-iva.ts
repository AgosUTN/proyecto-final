/**
 * Condición frente al IVA (modelo de dominio, COMPROBANTE.condicion_iva_receptor). La usan el receptor de una venta y
 * de sus comprobantes; define la letra de la factura (decisiones de implementación, COMPROBANTE).
 */
export enum CondicionIva {
  RESPONSABLE_INSCRIPTO = 'RESPONSABLE_INSCRIPTO',
  MONOTRIBUTISTA = 'MONOTRIBUTISTA',
  CONSUMIDOR_FINAL = 'CONSUMIDOR_FINAL',
  EXENTO = 'EXENTO',
  NO_RESPONSABLE = 'NO_RESPONSABLE',
}
