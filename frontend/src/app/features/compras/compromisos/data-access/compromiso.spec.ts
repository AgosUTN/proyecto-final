import {
  filasDeAgenda,
  importeEnDinero,
  saldoAplicable,
  textoDeVencidasYPorVencer,
  totalAHoy,
} from './compromiso';
import { compromisoDePrueba } from './compromiso.fixture';

describe('Reglas de los compromisos de pago', () => {
  it('suma el interés al pendiente; un título pagado no tiene importe pendiente', () => {
    expect(totalAHoy(compromisoDePrueba())).toBe(1012.5);
    expect(totalAHoy(compromisoDePrueba({ estado: 'PAGADO', montoPendiente: 0 }))).toBe(0);
  });

  it('descuenta el saldo a favor, que no supera el disponible ni el total', () => {
    expect(importeEnDinero(1012.5, 300.1)).toBe(712.4);
    expect(saldoAplicable(1012.5, 300)).toBe(300);
    expect(saldoAplicable(200, 300)).toBe(200);
  });

  it('agrupa las cuotas de la agenda por su día', () => {
    const compromiso = compromisoDePrueba();
    const dia = { vencido: true, montoPendiente: 1000, interesMora: 0, compromisos: [compromiso] };
    const filas = filasDeAgenda({
      diasAnticipacion: 7,
      dias: [
        { ...dia, fecha: '2026-11-30' },
        { ...dia, fecha: '2026-12-15', compromisos: [compromisoDePrueba({ id: 8 })] },
      ],
    });
    expect(filas.map((f) => [f.dia.fecha, f.compromiso.id])).toEqual([
      ['2026-11-30', 7],
      ['2026-12-15', 8],
    ]);
  });

  it('describe las cuotas vencidas y por vencer', () => {
    expect(textoDeVencidasYPorVencer(0, 0)).toBe('Sin cuotas vencidas ni por vencer');
    expect(textoDeVencidasYPorVencer(1, 0)).toBe('1 cuota vencida');
    expect(textoDeVencidasYPorVencer(3, 2)).toBe('3 cuotas vencidas y 2 por vencer');
  });
});
