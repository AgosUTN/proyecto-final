import { components } from '@core/http/generated/api';

/** Cliente mayorista de la búsqueda (contrato: `ClienteMayoristaFila`). */
export type ClienteMayoristaOpcionDto = components['schemas']['ClienteMayoristaFila'];

/** Crédito, situación y cuotas impagas del cliente elegido (contrato: `CuentaCorrienteMayorista`). */
export type CuentaCorrienteDto = components['schemas']['CuentaCorrienteMayorista'];
