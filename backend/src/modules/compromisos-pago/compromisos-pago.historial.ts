import { auditoriaService } from '../auditoria/auditoria.service';
import { EstadoCompromisoPago } from './compromiso-pago.entity';

/** Hechos de un compromiso que muestra su ficha. */
export enum HechoCompromiso {
  GENERADO = 'GENERADO',
  RECLAMO_ABIERTO = 'RECLAMO_ABIERTO',
  RECLAMO_RESUELTO = 'RECLAMO_RESUELTO',
  PAGADO = 'PAGADO',
}

export interface MovimientoDeCompromiso {
  hecho: HechoCompromiso;
  fechaHora: Date;
  usuario: string;
  /** Motivo del reclamo, al abrirlo. */
  motivo: string | null;
}

const CAMBIO_DE_ESTADO = /^(?:ALTA|MODIFICACION)_estado_FROM_(\w+)_TO_(\w+)$/;
const MOTIVO_DE_RECLAMO = /^MODIFICACION_motivo_reclamo_FROM_NULL_TO_([\s\S]+)$/;

function hechoDe(anterior: string, nuevo: string): HechoCompromiso {
  if (nuevo === EstadoCompromisoPago.EN_RECLAMO) return HechoCompromiso.RECLAMO_ABIERTO;
  if (nuevo === EstadoCompromisoPago.PAGADO) return HechoCompromiso.PAGADO;
  return anterior === EstadoCompromisoPago.EN_RECLAMO ? HechoCompromiso.RECLAMO_RESUELTO : HechoCompromiso.GENERADO;
}

/**
 * Historial de un compromiso, en el orden en que ocurrió. Sale de su auditoría (decisiones de implementación,
 * COMPROMISO_PAGO): el compromiso solo guarda su estado actual y el motivo del reclamo abierto.
 */
export async function historialDe(compromisoId: number): Promise<MovimientoDeCompromiso[]> {
  const registros = await auditoriaService.registrosDe('COMPROMISO_PAGO', compromisoId);
  // Cada apertura registra su motivo en la misma operación: el primero corresponde a la primera, y así sucesivamente
  const motivos = registros.flatMap(({ motivoSistema }) => MOTIVO_DE_RECLAMO.exec(motivoSistema)?.[1] ?? []);
  let abiertos = 0;
  return registros.flatMap(({ motivoSistema, fechaHora, usuario }) => {
    const cambio = CAMBIO_DE_ESTADO.exec(motivoSistema);
    if (!cambio) return [];
    const hecho = hechoDe(cambio[1]!, cambio[2]!);
    const motivo = hecho === HechoCompromiso.RECLAMO_ABIERTO ? (motivos[abiertos++] ?? null) : null;
    return [{ hecho, fechaHora, usuario: usuario.nombreUsuario, motivo }];
  });
}
