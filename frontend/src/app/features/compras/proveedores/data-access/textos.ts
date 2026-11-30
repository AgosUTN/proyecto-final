import { CondicionTributaria } from './models/proveedor-fila.dto';
import { MetodoPagoProveedor } from './models/proveedor-detalle.dto';

/**
 * Textos de los valores fijos del proveedor. Tipados con los tipos del contrato: un valor nuevo del backend no compila
 * hasta tener su texto. El orden de las claves es el que se muestra.
 */
export const TEXTOS_CONDICION: Record<CondicionTributaria, string> = {
  IVA: 'Responsable inscripto en IVA',
  MONOTRIBUTO: 'Monotributo',
  EXENTO: 'Exento',
};

export const TEXTOS_METODO_PAGO: Record<MetodoPagoProveedor, string> = {
  TRANSFERENCIA: 'Transferencia',
  CHEQUE: 'Cheque',
  EFECTIVO: 'Efectivo',
};

export const CONDICIONES = Object.keys(TEXTOS_CONDICION) as CondicionTributaria[];
export const METODOS_PAGO = Object.keys(TEXTOS_METODO_PAGO) as MetodoPagoProveedor[];
