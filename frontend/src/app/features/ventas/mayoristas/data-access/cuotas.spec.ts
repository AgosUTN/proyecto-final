import { cuotaSegunPlazo, importeACredito, sumaDeCuotas, sumarDias } from './cuotas';

describe('cuotas de la venta mayorista', () => {
  it('suma días a un día calendario, también al cambiar de mes y de año', () => {
    expect(sumarDias('2026-12-07', 0)).toBe('2026-12-07');
    expect(sumarDias('2026-12-07', 30)).toBe('2027-01-06');
    expect(sumarDias('2028-02-28', 2)).toBe('2028-03-01');
  });

  it('propone una cuota por el total con el plazo del cliente; de contado, queda cobrada', () => {
    expect(cuotaSegunPlazo(45000, 30, '2026-12-07')).toEqual({
      importe: 45000,
      fechaVencimiento: '2027-01-06',
      pagada: false,
    });
    expect(cuotaSegunPlazo(45000, 0, '2026-12-07')).toEqual({
      importe: 45000,
      fechaVencimiento: '2026-12-07',
      pagada: true,
    });
  });

  it('suma los importes sin errores de redondeo y separa lo que queda a crédito', () => {
    const cuotas = [
      { importe: 0.1, fechaVencimiento: '2026-12-07', pagada: true },
      { importe: 0.2, fechaVencimiento: '2027-01-06', pagada: false },
      { importe: 1000.4, fechaVencimiento: '2027-02-05', pagada: false },
    ];
    expect(sumaDeCuotas(cuotas)).toBe(1000.7);
    expect(importeACredito(cuotas)).toBe(1000.6);
  });
});
