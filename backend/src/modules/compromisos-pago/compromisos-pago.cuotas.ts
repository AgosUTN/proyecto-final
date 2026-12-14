import { interesDeCentavos } from '../../shared/dinero';
import { sumarDias } from '../../shared/fecha';

/**
 * Cálculos de las cuotas de una factura (decisiones de implementación, COMPROMISO_PAGO). No consultan la base. Importes
 * en centavos y días calendario de Argentina.
 */

/** Plan de pago que copió la factura. */
export interface PlanDePago {
  importeTotal: number;
  fechaEmision: string;
  cantidadCuotas: number;
  diasPrimeraCuota: number;
  diasEntreCuotas: number;
}

export interface CuotaDelPlan {
  numeroCuota: number;
  montoTotal: number;
  plazoPagoDias: number;
  fechaVencimiento: string;
}

/**
 * Cuotas de un plan. Las partes son iguales, redondeadas al centavo, y la última absorbe la diferencia (reemplaza
 * RNS-CPG-04). La cuota n vence a los `diasPrimeraCuota` + (n − 1) × `diasEntreCuotas` días de la emisión.
 */
export function cuotasDe(plan: PlanDePago): CuotaDelPlan[] {
  const { importeTotal, cantidadCuotas } = plan;
  // Con un total de pocos centavos, el redondeo no puede dejar la última cuota por debajo de 0
  const parte =
    cantidadCuotas === 1
      ? importeTotal
      : Math.min(Math.round(importeTotal / cantidadCuotas), Math.floor(importeTotal / (cantidadCuotas - 1)));
  return Array.from({ length: cantidadCuotas }, (_, indice) => {
    const plazoPagoDias = plan.diasPrimeraCuota + indice * plan.diasEntreCuotas;
    const ultima = indice === cantidadCuotas - 1;
    return {
      numeroCuota: indice + 1,
      montoTotal: ultima ? importeTotal - parte * (cantidadCuotas - 1) : parte,
      plazoPagoDias,
      fechaVencimiento: sumarDias(plan.fechaEmision, plazoPagoDias),
    };
  });
}

/** Días de atraso de una cuota a una fecha; 0 si todavía no venció. Vence al terminar su día. */
export function diasDeAtraso(fechaVencimiento: string, hasta: string): number {
  const dias = (Date.parse(hasta) - Date.parse(fechaVencimiento)) / 86_400_000;
  return Math.max(Math.round(dias), 0);
}

/**
 * Interés por mora de una cuota a una fecha (complementa RNS-CPG-05): importe × tasa anual / 100 × días de atraso / 365,
 * redondeado al centavo.
 */
export function interesPorMora(
  cuota: { montoTotal: number; tasaInteresMoraAnual: number; fechaVencimiento: string },
  hasta: string,
): number {
  return interesDeCentavos(
    cuota.montoTotal,
    Number(cuota.tasaInteresMoraAnual),
    diasDeAtraso(cuota.fechaVencimiento, hasta),
  );
}
