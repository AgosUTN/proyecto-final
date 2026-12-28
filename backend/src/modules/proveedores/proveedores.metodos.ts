import { MetodoPagoProveedor } from './proveedor.entity';

const METODOS = Object.values(MetodoPagoProveedor);

/** Métodos de pago que acepta un proveedor, guardados como códigos separados por comas. Un texto ajeno se omite. */
export function metodosDe(texto: string): MetodoPagoProveedor[] {
  const guardados = new Set(texto.split(',').map((metodo) => metodo.trim()));
  return METODOS.filter((metodo) => guardados.has(metodo));
}
