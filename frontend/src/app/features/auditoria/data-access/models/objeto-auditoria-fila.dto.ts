import { components } from '@core/http/generated/api';

/** Fila del listado de auditoría (contrato: `ObjetoAuditoriaFila`). */
export type ObjetoAuditoriaFilaDto = components['schemas']['ObjetoAuditoriaFila'];
export type EntidadAuditada = ObjetoAuditoriaFilaDto['entidad'];
export type AccionAuditoria = ObjetoAuditoriaFilaDto['accion'];
