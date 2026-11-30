import { z } from 'zod';

/** Multiplicadores de los diez primeros dígitos para calcular el dígito verificador del CUIT (módulo 11). */
const MULTIPLICADORES = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** Quita guiones y espacios: `30-71234567-1` → `30712345671`. */
export function normalizarCuit(cuit: string): string {
  return cuit.replace(/[-\s]/g, '');
}

/**
 * Si el CUIT tiene 11 dígitos y su dígito verificador es correcto. El verificador es 11 menos el resto de dividir por
 * 11 la suma de los diez primeros dígitos por sus multiplicadores; si da 11 es 0 y si da 10 es 9.
 */
export function cuitValido(cuit: string): boolean {
  const normalizado = normalizarCuit(cuit);
  if (!/^\d{11}$/.test(normalizado)) return false;
  const digitos = [...normalizado].map(Number);
  const suma = MULTIPLICADORES.reduce((total, multiplicador, i) => total + multiplicador * digitos[i]!, 0);
  const resultado = 11 - (suma % 11);
  const verificador = resultado === 11 ? 0 : resultado === 10 ? 9 : resultado;
  return verificador === digitos[10];
}

/**
 * CUIT que llega en un JSON: 11 dígitos, con o sin guiones (`30-71234567-1` o `30712345671`), y dígito verificador
 * válido. El servicio lo guarda normalizado con `normalizarCuit`. Un CUIT inválido responde `FORMATO_INVALIDO`.
 */
export const cuitSchema = z
  .string()
  .trim()
  .regex(/^\d{2}-?\d{8}-?\d$/)
  .refine(cuitValido, { abort: true });
