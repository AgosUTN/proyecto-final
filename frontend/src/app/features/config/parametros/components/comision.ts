import { AbstractControl, ValidationErrors, Validators } from '@angular/forms';

/** Comisión en porcentaje: de 0 a 100 con hasta dos decimales, igual que en el backend. */
export const VALIDADORES_COMISION = [
  Validators.required,
  Validators.min(0),
  Validators.max(100),
  dosDecimales,
];

function dosDecimales(control: AbstractControl): ValidationErrors | null {
  const valor = control.value as number | null;
  return valor == null || Math.abs(valor * 100 - Math.round(valor * 100)) < 1e-6
    ? null
    : { decimales: true };
}

/** Texto del error de decimales, que `textoDeValidacion` no contempla. */
export function textoDeComision(errores: ValidationErrors | null): string | null {
  return errores?.['decimales'] ? 'Hasta dos decimales.' : null;
}
