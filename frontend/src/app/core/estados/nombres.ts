import { components } from '@core/http/generated/api';

type Venta = components['schemas']['VentaFila'];
type Comprobante = components['schemas']['ComprobanteFila'];
type Receptor = NonNullable<components['schemas']['VentaAlta']['receptor']>;
type Movimiento = components['schemas']['MovimientoStockFila'];
type Direccion = components['schemas']['DireccionAlta'];
type Resolucion = components['schemas']['ResolucionIncidencia']['resolucion'];
type Pedido = components['schemas']['PedidoDetalle'];
type Proveedor = components['schemas']['ProveedorDetalle'];
type Devolucion = components['schemas']['DevolucionDetalle'];

export type CanalVenta = Venta['canal'];
export type MedioPago = Venta['medioPago'];
export type CondicionIva = NonNullable<Receptor['condicionIva']>;
export type TipoDocumento = NonNullable<Receptor['tipoDocumento']>;
export type TipoMovimiento = Movimiento['tipo'];
export type MetodoPagoProveedor = Proveedor['metodosPago'][number];
export type Provincia = Direccion['provincia'];
export type OperadorLogistico = NonNullable<Pedido['operadorLogistico']>;
export type TipoDocumentoDestinatario = NonNullable<Pedido['tipoDocumento']>;
export type MotivoDevolucion = Devolucion['motivo'];
export type MetodoDevolucion = Devolucion['metodoDevolucion'];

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

type NotaCredito = NonNullable<components['schemas']['ComprobanteDeVenta']['notaCredito']>;

/** Motivo por el que se emite una nota de crédito parcial. */
export const NOMBRE_MOTIVO_NOTA: Record<NotaCredito['motivo'], string> = {
  CAMBIO_OPINION: 'Cambio de opinión',
  DEFECTO_FABRICACION: 'Defecto de fabricación',
  PRODUCTO_EQUIVOCADO: 'Producto equivocado',
  DANADO_EN_ENVIO: 'Dañado en el envío',
  DESCUENTO: 'Descuento',
  BONIFICACION: 'Bonificación',
  DIFERENCIA_PRECIO: 'Diferencia de precio',
  OTRO: 'Otro',
};

/** Cómo se devuelve el importe de una nota de crédito al cliente. */
export const NOMBRE_FORMA_REINTEGRO: Record<NonNullable<NotaCredito['formaReintegro']>, string> = {
  DINERO_EFECTIVO: 'Efectivo',
  TRANSFERENCIA_BANCARIA: 'Transferencia',
  REINTEGRO_PROCESADOR: 'Tarjeta',
  TIENDA_ONLINE: 'Tienda online',
};

/** Texto de cada tipo de comprobante. */
export const NOMBRE_TIPO_COMPROBANTE: Record<Comprobante['tipo'], string> = {
  FACTURA: 'Factura',
  NOTA_CREDITO: 'Nota de crédito',
  NOTA_DEBITO: 'Nota de débito',
  TICKET: 'Ticket',
};

/** Nombre de cada tipo de movimiento de stock (RNS-MOV-06). */
export const NOMBRE_TIPO_MOVIMIENTO: Record<TipoMovimiento, string> = {
  ENTRADA_COMPRA: 'Entrada por compra',
  VENTA_MOSTRADOR: 'Venta en mostrador',
  VENTA_ML: 'Venta en Mercado Libre',
  VENTA_ECOMMERCE: 'Venta en la tienda online',
  VENTA_REDES_SOCIALES: 'Venta por redes sociales',
  VENTA_MAYORISTA: 'Venta mayorista',
  DEVOLUCION: 'Devolución',
  AJUSTE_INVENTARIO: 'Ajuste de inventario',
  PERDIDA: 'Pérdida',
  REVERSION_VENTA: 'Reversión de venta',
};

/** Nombre de cada resolución de una incidencia de recepción (RNS-REC-06). */
export const NOMBRE_RESOLUCION: Record<Resolucion, string> = {
  ACEPTADO: 'Aceptación',
  NOTA_CREDITO_PROVEEDOR: 'Nota de crédito del proveedor',
  DEVOLUCION_AL_PROVEEDOR: 'Devolución al proveedor',
  ESPERAR_REPOSICION: 'Reposición del proveedor',
};

/** Nombres de las jurisdicciones, en el orden en que se ofrecen en los filtros y en los formularios. */
export const NOMBRE_PROVINCIA: Record<Provincia, string> = {
  BUENOS_AIRES: 'Buenos Aires',
  CIUDAD_AUTONOMA_DE_BUENOS_AIRES: 'Ciudad Autónoma de Buenos Aires',
  CATAMARCA: 'Catamarca',
  CHACO: 'Chaco',
  CHUBUT: 'Chubut',
  CORDOBA: 'Córdoba',
  CORRIENTES: 'Corrientes',
  ENTRE_RIOS: 'Entre Ríos',
  FORMOSA: 'Formosa',
  JUJUY: 'Jujuy',
  LA_PAMPA: 'La Pampa',
  LA_RIOJA: 'La Rioja',
  MENDOZA: 'Mendoza',
  MISIONES: 'Misiones',
  NEUQUEN: 'Neuquén',
  RIO_NEGRO: 'Río Negro',
  SALTA: 'Salta',
  SAN_JUAN: 'San Juan',
  SAN_LUIS: 'San Luis',
  SANTA_CRUZ: 'Santa Cruz',
  SANTA_FE: 'Santa Fe',
  SANTIAGO_DEL_ESTERO: 'Santiago del Estero',
  TIERRA_DEL_FUEGO: 'Tierra del Fuego, Antártida e Islas del Atlántico Sur',
  TUCUMAN: 'Tucumán',
};

/** Métodos con los que se paga a un proveedor, en el orden en que se guardan y se ofrecen. */
export const NOMBRE_METODO_PAGO: Record<MetodoPagoProveedor, string> = {
  TRANSFERENCIA: 'Transferencia',
  CHEQUE: 'Cheque',
  EFECTIVO: 'Efectivo',
};

/** Operador que transporta un pedido (decisiones de implementación, PEDIDO). */
export const NOMBRE_OPERADOR: Record<OperadorLogistico, string> = {
  PROPIO: 'Reparto propio',
  ANDREANI: 'Andreani',
};

/** Documento del destinatario de un envío (decisiones de implementación, PEDIDO). */
export const NOMBRE_DOCUMENTO_DESTINATARIO: Record<TipoDocumentoDestinatario, string> = {
  DNI: 'DNI',
  CUIT: 'CUIT',
};

/** Motivo de una devolución (RNS-DEV-07). Los tres primeros son imputables al negocio y no tienen plazo. */
export const NOMBRE_MOTIVO_DEVOLUCION: Record<MotivoDevolucion, string> = {
  DEFECTO_FABRICACION: 'Defecto de fabricación',
  PRODUCTO_EQUIVOCADO: 'Producto equivocado',
  DANADO_EN_ENVIO: 'Dañado en el envío',
  CAMBIO_OPINION: 'Cambio de opinión',
  OTRO: 'Otro motivo',
};

/** Motivos imputables al negocio: se admiten fuera del plazo de la política y proponen reembolsar el envío. */
export const MOTIVOS_IMPUTABLES: readonly MotivoDevolucion[] = [
  'DEFECTO_FABRICACION',
  'PRODUCTO_EQUIVOCADO',
  'DANADO_EN_ENVIO',
];

/** Método del reintegro de una devolución (decisiones de implementación, DEVOLUCIÓN). */
export const NOMBRE_METODO_DEVOLUCION: Record<MetodoDevolucion, string> = {
  DINERO_EFECTIVO: 'Efectivo',
  TRANSFERENCIA_BANCARIA: 'Transferencia bancaria',
  REINTEGRO_PROCESADOR: 'Reintegro al medio de pago',
  CREDITO_TIENDA: 'Crédito en la tienda',
  CUPON: 'Cupón',
  MERCADO_LIBRE_REVERSAL: 'Reversión de Mercado Libre',
  TIENDA_ONLINE: 'Reintegro en la tienda online',
};
