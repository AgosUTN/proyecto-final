import { components } from '@core/http/generated/api';

/** Título a pagar del listado (contrato: `CompromisoPagoFila`). */
export type CompromisoFilaDto = components['schemas']['CompromisoPagoFila'];
/** Ficha del título, con su factura, su pago y su historial (contrato: `CompromisoPagoDetalle`). */
export type CompromisoDetalleDto = components['schemas']['CompromisoPagoDetalle'];
/** Mora de un título a una fecha (contrato: `MoraDeCompromiso`). */
export type MoraDto = components['schemas']['MoraDeCompromiso'];
/** Pago de un título (contrato: `PagoProveedorAlta`). */
export type PagoAltaDto = components['schemas']['PagoProveedorAlta'];
/** Agenda de vencimientos por día (contrato: `VencimientosCompromisos`). */
export type VencimientosDto = components['schemas']['VencimientosCompromisos'];
/** Cantidad de cuotas vencidas y por vencer (contrato: `ContadorVencimientos`). */
export type ContadorVencimientosDto = components['schemas']['ContadorVencimientos'];
export type MovimientoDto = components['schemas']['MovimientoDeCompromiso'];
export type ProveedorOpcionDto = components['schemas']['ProveedorFila'];
