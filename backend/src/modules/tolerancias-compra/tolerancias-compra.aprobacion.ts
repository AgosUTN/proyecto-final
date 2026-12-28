import type { Permiso } from '../../shared/auth/permisos';
import { ApiError, type DefinicionError, type ExcesoTolerancia } from '../../shared/http/api-error';

/** Errores con los que un documento informa una tolerancia superada. */
export interface ErroresDeTolerancia {
  TOLERANCIA_SUPERADA: DefinicionError;
  MOTIVO_APROBACION_REQUERIDO: DefinicionError;
}

/**
 * Aprobación de un documento de compra según los valores que superan una tolerancia (decisiones de implementación,
 * TOLERANCIA_COMPRA). Es la misma para el remito y la factura: sin el permiso `compras:aprobar-tolerancia` el documento
 * no se registra, y con él, el motivo es obligatorio. El error informa cada valor con su máximo y su exceso. Devuelve el
 * motivo que se guarda, o `null` si ningún valor supera su tolerancia.
 */
export function aprobarExcesos(
  excesos: ExcesoTolerancia[],
  motivo: string | null,
  permisos: readonly Permiso[],
  errores: ErroresDeTolerancia,
): string | null {
  if (excesos.length === 0) return null;
  if (!permisos.includes('compras:aprobar-tolerancia')) {
    const campos = Object.fromEntries(excesos.map((exceso) => [exceso.campo, errores.TOLERANCIA_SUPERADA.code]));
    throw new ApiError(errores.TOLERANCIA_SUPERADA, { campos, excesos });
  }
  if (!motivo) throw new ApiError(errores.MOTIVO_APROBACION_REQUERIDO, { campo: 'motivoAprobacion', excesos });
  return motivo;
}

/**
 * Mayor valor que admite una tolerancia: `valor` × (1 + tolerancia / 100), redondeado hacia abajo. Sirve para cantidades
 * y para importes en centavos. Se calcula con enteros, en centésimos de porcentaje, para que una tolerancia con dos
 * decimales no pase por punto flotante.
 */
export function maximoConTolerancia(valor: number, toleranciaPorcentaje: number): number {
  return Number((BigInt(valor) * BigInt(10_000 + Math.round(toleranciaPorcentaje * 100))) / 10_000n);
}
