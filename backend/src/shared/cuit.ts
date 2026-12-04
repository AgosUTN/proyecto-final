import { z } from 'zod';

/**
 * CUIT de proveedores y clientes mayoristas (decisiones de implementación, PROVEEDOR y CLIENTE_MAYORISTA). Se acepta
 * con o sin guiones y se guarda con 11 dígitos.
 */

/** CUIT con o sin guiones: `20-12345678-6` o `20123456786`. */
const FORMATO_CUIT = /^\d{2}-?\d{8}-?\d$/;

/** Pesos del dígito verificador del CUIT, sobre sus diez primeros dígitos. */
const PESOS_CUIT = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** CUIT de entrada, con o sin guiones; se normaliza a 11 dígitos. El dígito verificador lo controla el servicio. */
export const cuitSchema = z
  .string()
  .trim()
  .regex(FORMATO_CUIT)
  .overwrite((cuit) => cuit.replace(/-/g, ''));

/**
 * Verificador igual a 11 menos el resto de dividir la suma ponderada por 11. Un resultado de 11 equivale a 0 y uno de
 * 10 hace inválido al CUIT. Recibe el CUIT ya normalizado a 11 dígitos.
 */
export function cuitValido(cuit: string): boolean {
  const suma = PESOS_CUIT.reduce((total, peso, i) => total + peso * Number(cuit[i]), 0);
  const verificador = 11 - (suma % 11);
  const esperado = verificador === 11 ? 0 : verificador;
  return esperado !== 10 && esperado === Number(cuit[10]);
}

/** La búsqueda por CUIT admite guiones, igual que el alta: «20-1234» busca «201234». */
export function normalizarBusquedaCuit(q: string | undefined): string | undefined {
  return q && /^[\d-]+$/.test(q) ? q.replace(/-/g, '') : q;
}
