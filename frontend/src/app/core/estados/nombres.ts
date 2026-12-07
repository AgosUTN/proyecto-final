import { components } from '@core/http/generated/api';

type Venta = components['schemas']['VentaFila'];
type Comprobante = components['schemas']['ComprobanteFila'];
type Receptor = NonNullable<components['schemas']['VentaAlta']['receptor']>;

export type CanalVenta = Venta['canal'];
export type MedioPago = Venta['medioPago'];
export type CondicionIva = NonNullable<Receptor['condicionIva']>;
export type TipoDocumento = NonNullable<Receptor['tipoDocumento']>;

/** Texto de interfaz de cada canal de venta (el contrato envía el valor del enum). */
export const NOMBRE_CANAL: Record<CanalVenta, string> = {
  MOSTRADOR: 'Mostrador',
  MERCADO_LIBRE: 'Mercado Libre',
  ECOMMERCE_PROPIO: 'Tienda online propia',
  REDES_SOCIALES: 'Redes sociales',
  VENTA_MANUAL_MAYORISTA: 'Venta mayorista',
};

/** Texto de interfaz de cada medio de pago (RNS-MPG-01). */
export const NOMBRE_MEDIO: Record<MedioPago, string> = {
  EFECTIVO: 'Efectivo',
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
  TRANSFERENCIA: 'Transferencia',
};

/** Condiciones frente al IVA de un comprador, en el orden del selector. */
export const NOMBRE_CONDICION_IVA: Record<CondicionIva, string> = {
  CONSUMIDOR_FINAL: 'Consumidor final',
  RESPONSABLE_INSCRIPTO: 'Responsable inscripto',
  MONOTRIBUTISTA: 'Monotributista',
  EXENTO: 'Exento',
  NO_RESPONSABLE: 'No responsable',
};

/** Documentos que identifican al comprador sin CUIT. */
export const NOMBRE_TIPO_DOCUMENTO: Record<TipoDocumento, string> = {
  DNI: 'DNI',
  CUIL: 'CUIL',
  CDI: 'CDI',
  PASAPORTE: 'Pasaporte',
};

/** Texto de cada tipo de comprobante. */
export const NOMBRE_TIPO_COMPROBANTE: Record<Comprobante['tipo'], string> = {
  FACTURA: 'Factura',
  NOTA_CREDITO: 'Nota de crédito',
  NOTA_DEBITO: 'Nota de débito',
  TICKET: 'Ticket',
};
