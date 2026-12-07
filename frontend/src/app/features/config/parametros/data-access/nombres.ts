import { CanalVentaFilaDto } from './models/canal-venta.dto';
import { CondicionIvaNegocio } from './models/datos-fiscales.dto';
import { MedioPagoFilaDto } from './models/medio-pago.dto';

/** Texto de interfaz de cada canal de venta (el contrato envía el valor del enum). */
export const NOMBRE_CANAL: Record<CanalVentaFilaDto['nombre'], string> = {
  MOSTRADOR: 'Mostrador',
  MERCADO_LIBRE: 'Mercado Libre',
  ECOMMERCE_PROPIO: 'Tienda online propia',
  REDES_SOCIALES: 'Redes sociales',
  VENTA_MANUAL_MAYORISTA: 'Venta mayorista',
};

/** Texto de interfaz de cada medio de pago (RNS-MPG-01). */
export const NOMBRE_MEDIO: Record<MedioPagoFilaDto['nombre'], string> = {
  EFECTIVO: 'Efectivo',
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
  TRANSFERENCIA: 'Transferencia',
};

/** Condiciones frente al IVA del negocio, en el orden del selector (decisiones de implementación, DATOS_FISCALES). */
export const OPCIONES_CONDICION_IVA_NEGOCIO: [CondicionIvaNegocio, string][] = [
  ['RESPONSABLE_INSCRIPTO', 'Responsable inscripto'],
  ['MONOTRIBUTISTA', 'Monotributista'],
  ['EXENTO', 'Exento'],
];
