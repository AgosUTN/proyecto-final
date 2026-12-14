import { components } from '@core/http/generated/api';

/** Saldos, facturas con sus cuotas y movimientos de un proveedor (contrato: `CuentaCorrienteProveedor`). */
export type CuentaCorrienteDto = components['schemas']['CuentaCorrienteProveedor'];
export type FacturaCuentaDto = components['schemas']['FacturaDeCuentaCorriente'];
export type MovimientoCuentaDto = components['schemas']['MovimientoDeCuentaCorriente'];
