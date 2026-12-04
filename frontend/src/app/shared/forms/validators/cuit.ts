import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Pesos del dígito verificador, sobre los diez primeros dígitos. */
const PESOS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/**
 * Si el dígito verificador de un CUIT es correcto, con el mismo cálculo que el backend (decisiones de implementación,
 * PROVEEDOR): 11 menos el resto de dividir la suma ponderada por 11; 11 equivale a 0 y 10 hace inválido al CUIT.
 * Recibe el CUIT con o sin guiones.
 */
export function verificadorCuitValido(cuit: string): boolean {
  const digitos = cuit.replace(/-/g, '');
  if (!/^\d{11}$/.test(digitos)) return false;
  const suma = PESOS.reduce((total, peso, i) => total + peso * Number(digitos[i]), 0);
  const resultado = 11 - (suma % 11);
  const esperado = resultado === 11 ? 0 : resultado;
  return esperado !== 10 && esperado === Number(digitos[10]);
}

/**
 * Valida el dígito verificador de un CUIT que ya tiene el formato de 11 dígitos, con o sin guiones. Un valor vacío o
 * con otro formato no se evalúa: lo controlan `Validators.required` y `Validators.pattern`.
 */
export function validadorCuit(control: AbstractControl): ValidationErrors | null {
  const valor: unknown = control.value;
  if (typeof valor !== 'string' || !/^\d{2}-?\d{8}-?\d$/.test(valor.trim())) return null;
  return verificadorCuitValido(valor.trim()) ? null : { cuit: true };
}
