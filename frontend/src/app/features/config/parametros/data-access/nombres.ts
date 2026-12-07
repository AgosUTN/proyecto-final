import { CondicionIvaNegocio } from './models/datos-fiscales.dto';

// Los textos de canales y medios de pago son los del sistema (`core/estados/nombres.ts`)
export { NOMBRE_CANAL, NOMBRE_MEDIO } from '@core/estados/nombres';

/** Condiciones frente al IVA del negocio, en el orden del selector (decisiones de implementación, DATOS_FISCALES). */
export const OPCIONES_CONDICION_IVA_NEGOCIO: [CondicionIvaNegocio, string][] = [
  ['RESPONSABLE_INSCRIPTO', 'Responsable inscripto'],
  ['MONOTRIBUTISTA', 'Monotributista'],
  ['EXENTO', 'Exento'],
];
