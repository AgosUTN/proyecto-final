import { components } from '@core/http/generated/api';

/** Comprobante emitido, con su receptor, su venta y su autorización (contrato: `ComprobanteFila`). */
export type ComprobanteFilaDto = components['schemas']['ComprobanteFila'];

/** Venta del listado de pendientes de facturación (contrato: `VentaFila`). */
export type VentaFilaDto = components['schemas']['VentaFila'];

/** Resultado de facturar varias ventas (contrato: `FacturacionLote`). */
export type FacturacionLoteDto = components['schemas']['FacturacionLote'];

export type VentaRechazadaDto = FacturacionLoteDto['rechazadas'][number];
