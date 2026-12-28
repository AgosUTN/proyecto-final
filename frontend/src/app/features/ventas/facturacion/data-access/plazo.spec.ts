import { fueraDePlazo, limiteDeFacturacion, ultimoDiaFueraDePlazo } from './plazo';

describe('plazo de facturación', () => {
  it('vence el último día del mes de la venta, según la fecha de Argentina', () => {
    expect(limiteDeFacturacion('2026-11-28T15:00:00.000Z')).toBe('2026-11-30');
    expect(limiteDeFacturacion('2027-02-03T15:00:00.000Z')).toBe('2027-02-28');
    // 1 de diciembre en UTC, todavía 30 de noviembre en Argentina
    expect(limiteDeFacturacion('2026-12-01T01:00:00.000Z')).toBe('2026-11-30');
  });

  it('una venta queda fuera de plazo al comenzar el mes siguiente', () => {
    const venta = '2026-11-28T15:00:00.000Z';
    expect(fueraDePlazo(venta, new Date('2026-12-01T01:00:00.000Z'))).toBe(false);
    expect(fueraDePlazo(venta, new Date('2026-12-01T12:00:00.000Z'))).toBe(true);
  });

  it('informa el último día fuera de plazo, también en el cambio de año', () => {
    expect(ultimoDiaFueraDePlazo(new Date('2026-12-13T12:00:00.000Z'))).toBe('2026-11-30');
    expect(ultimoDiaFueraDePlazo(new Date('2027-01-05T12:00:00.000Z'))).toBe('2026-12-31');
  });
});
