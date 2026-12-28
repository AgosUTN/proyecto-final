import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Cantidad de decimales de un número, sobre su representación más corta: `String(19.99)` es `'19.99'` aunque el
 * número guardado no sea exactamente 19,99. No multiplica, porque en punto flotante `19.99 * 100` no da un entero.
 * Contempla la notación exponencial (`1.5e-7` tiene ocho decimales).
 */
function cantidadDeDecimales(valor: number): number {
  const [mantisa, exponente = '0'] = String(valor).toLowerCase().split('e');
  const decimales = mantisa.split('.')[1]?.length ?? 0;
  return Math.max(0, decimales - Number(exponente));
}

/**
 * Admite números con hasta `max` decimales, igual que los esquemas del backend para porcentajes y montos. Un valor
 * vacío o que no es un número no se evalúa: lo controlan `Validators.required` y el propio campo.
 */
export function maxDecimales(max: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const valor: unknown = control.value;
    if (typeof valor !== 'number' || !Number.isFinite(valor)) return null;
    return cantidadDeDecimales(valor) <= max ? null : { decimales: { max } };
  };
}
