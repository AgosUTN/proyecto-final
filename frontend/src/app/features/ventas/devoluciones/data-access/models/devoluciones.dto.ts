import { components } from '@core/http/generated/api';

export type DevolucionFilaDto = components['schemas']['DevolucionFila'];
export type DevolucionDetalleDto = components['schemas']['DevolucionDetalle'];
export type VentaDevolvibleDto = components['schemas']['VentaDevolvible'];
export type VentaParaDevolverDto = components['schemas']['VentaParaDevolver'];
export type LineaDevolvibleDto = VentaParaDevolverDto['lineas'][number];
export type SolicitudDevolucionDto = components['schemas']['SolicitudDevolucion'];
export type EvaluacionDevolucionDto = components['schemas']['EvaluacionDevolucion'];
export type RecepcionDevolucionDto = components['schemas']['RecepcionDevolucion'];
export type RechazoRecepcionDto = components['schemas']['RechazoRecepcionDevolucion'];
export type ReintegroDevolucionDto = components['schemas']['ReintegroDevolucion'];
