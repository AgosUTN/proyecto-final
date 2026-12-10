import { z } from 'zod';

/**
 * CUIT de proveedores y clientes mayoristas (decisiones de implementación, PROVEEDOR y CLIENTE_MAYORISTA). Se acepta
 * con o sin guiones y se guarda con 11 dígitos.
 */

/** CUIT con o sin guiones: `20-12345678-6` o `20123456786`. */
const FORMATO_CUIT = /^\d{2}-?\d{8}-?\d$/;

/** Pesos del dígito verificador, sobre los diez primeros dígitos. */
const PESOS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/**
 * Si el dígito verificador de un CUIT de 11 dígitos es correcto: 11 menos el resto de dividir la suma ponderada por 11.
 * Un resultado de 11 equivale a 0 y uno de 10 hace inválido al CUIT.
 */
export function verificadorCuitValido(cuit: string): boolean {
  if (!/^\d{11}$/.test(cuit)) return false;
  const suma = PESOS.reduce((total, peso, i) => total + peso * Number(cuit[i]), 0);
  const resultado = 11 - (suma % 11);
  const esperado = resultado === 11 ? 0 : resultado;
  return esperado !== 10 && esperado === Number(cuit[10]);
}

/**
 * CUIT de entrada, con o sin guiones; queda con 11 dígitos. Es una validación de forma (convenciones, sección 4): un
 * formato o un dígito verificador incorrectos responden 400 `VALIDACION` con `FORMATO_INVALIDO` en el campo.
 */
export const cuitSchema = z
  .string()
  .trim()
  .regex(FORMATO_CUIT)
  .overwrite((cuit) => cuit.replace(/-/g, ''))
  .refine(verificadorCuitValido, { abort: true });

/** CUIT de 11 dígitos con sus guiones, para mostrarlo: `20123456786` → `20-12345678-6`. */
export const cuitConGuiones = (cuit: string) => `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;

/** La búsqueda por CUIT admite guiones y espacios, igual que el alta: «20-1234 5» busca «2012345». */
export function normalizarBusquedaCuit(q: string | undefined): string | undefined {
  return q && /^[\d\s-]+$/.test(q) ? q.replace(/[\s-]/g, '') : q;
}
