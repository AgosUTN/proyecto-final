import { describe, expect, it } from 'vitest';
import { cuotasDe, diasDeAtraso, interesPorMora } from '../src/modules/compromisos-pago/compromisos-pago.cuotas';

const plan = (importeTotal: number, cantidadCuotas: number, diasPrimeraCuota = 30, diasEntreCuotas = 30) => ({
  importeTotal,
  cantidadCuotas,
  diasPrimeraCuota,
  diasEntreCuotas,
  fechaEmision: '2026-12-12',
});
const montos = (importeTotal: number, cantidadCuotas: number) =>
  cuotasDe(plan(importeTotal, cantidadCuotas)).map((cuota) => cuota.montoTotal);

describe('Cuotas de una factura', () => {
  it('RNS-CPG-04: partes iguales al centavo y la última absorbe la diferencia', () => {
    expect(montos(10_000, 3)).toEqual([3333, 3333, 3334]);
    expect(montos(20_000, 3)).toEqual([6667, 6667, 6666]);
    expect(montos(36_300, 1)).toEqual([36_300]);
  });

  it('con un total de pocos centavos ninguna cuota es negativa', () => {
    const partes = montos(5, 9);
    expect(partes.every((monto) => monto >= 0)).toBe(true);
    expect(partes.reduce((total, monto) => total + monto, 0)).toBe(5);
  });

  it('RNS-CPG-03: cada cuota vence a los días de la primera más los que hay entre cuotas', () => {
    expect(cuotasDe(plan(30_000, 3, 10, 30)).map((c) => [c.plazoPagoDias, c.fechaVencimiento])).toEqual([
      [10, '2026-12-22'],
      [40, '2027-01-21'],
      [70, '2027-02-20'],
    ]);
    expect(cuotasDe(plan(30_000, 1, 0, 0))[0]).toMatchObject({ plazoPagoDias: 0, fechaVencimiento: '2026-12-12' });
  });
});

describe('Interés por mora', () => {
  const cuota = { montoTotal: 1_000_000, tasaInteresMoraAnual: 36, fechaVencimiento: '2026-12-01' };

  it('RNS-CPG-05: importe × tasa anual × días de atraso / 365, redondeado al centavo', () => {
    expect(interesPorMora(cuota, '2026-12-11')).toBe(9863);
    expect(interesPorMora({ ...cuota, tasaInteresMoraAnual: 0 }, '2026-12-11')).toBe(0);
  });

  it('no corre hasta el día siguiente del vencimiento', () => {
    expect(diasDeAtraso('2026-12-01', '2026-11-20')).toBe(0);
    expect(diasDeAtraso('2026-12-01', '2026-12-01')).toBe(0);
    expect(diasDeAtraso('2026-12-01', '2026-12-02')).toBe(1);
    expect(interesPorMora(cuota, '2026-12-01')).toBe(0);
  });
});
