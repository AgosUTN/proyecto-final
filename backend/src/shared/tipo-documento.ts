/**
 * Documento que identifica al comprador sin CUIT (decisiones de implementación, VENTA). La usan la venta y el
 * comprobante.
 */
/**
 * Documento del destinatario de un envío (decisiones de implementación, PEDIDO): DNI o CUIT. Lo informan la venta con
 * envío y su pedido.
 */
export enum TipoDocumentoDestinatario {
  DNI = 'DNI',
  CUIT = 'CUIT',
}

export enum TipoDocumento {
  DNI = 'DNI',
  CUIL = 'CUIL',
  CDI = 'CDI',
  PASAPORTE = 'PASAPORTE',
}
