import { ValidatorFn } from '@angular/forms';

/** Multiplicadores de los diez primeros dígitos para calcular el dígito verificador del CUIT (módulo 11). */
const MULTIPLICADORES = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** Quita guiones y espacios: `30-71234567-1` → `30712345671`. */
export function normalizarCuit(cuit: string): string {
  return cuit.replace(/[-\s]/g, '');
}

/**
 * Si el CUIT tiene 11 dígitos (con o sin guiones) y su dígito verificador es correcto. Es la misma regla que valida el
 * backend (`shared/cuit.ts`): 11 menos el resto de dividir por 11 la suma ponderada; si da 11 es 0 y si da 10 es 9.
 */
export function cuitValido(cuit: string): boolean {
  if (!/^\d{2}-?\d{8}-?\d$/.test(cuit.trim())) return false;
  const digitos = [...normalizarCuit(cuit)].map(Number);
  const suma = MULTIPLICADORES.reduce(
    (total, multiplicador, i) => total + multiplicador * digitos[i],
    0,
  );
  const resultado = 11 - (suma % 11);
  const verificador = resultado === 11 ? 0 : resultado === 10 ? 9 : resultado;
  return verificador === digitos[10];
}

/**
 * Validador de formularios para un CUIT. Un campo vacío lo resuelve `Validators.required`; un CUIT inválido deja el
 * error `{ cuit: true }`, que `textoDeValidacion` traduce.
 *
 * cuit: ['', [Validators.required, validadorCuit]]
 */
export const validadorCuit: ValidatorFn = (control) => {
  const valor: unknown = control.value;
  if (valor === null || valor === undefined || valor === '') return null;
  return cuitValido(String(valor)) ? null : { cuit: true };
};
