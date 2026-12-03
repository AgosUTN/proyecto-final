import { Validators } from '@angular/forms';
import { maxDecimales } from '@shared/forms/validators/decimales';

/** Comisión en porcentaje: de 0 a 100 con hasta dos decimales, igual que en el backend. */
export const VALIDADORES_COMISION = [
  Validators.required,
  Validators.min(0),
  Validators.max(100),
  maxDecimales(2),
];
