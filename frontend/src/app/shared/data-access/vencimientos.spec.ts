import { textoDeDias, textoDeVencimientos } from './vencimientos';

const plan = (cantidadCuotas: number, diasPrimeraCuota: number, diasEntreCuotas: number) => ({
  cantidadCuotas,
  diasPrimeraCuota,
  diasEntreCuotas,
});

describe('Vencimientos de una condición de pago', () => {
  it('una sola cuota: el día de la factura o a sus días', () => {
    expect(textoDeVencimientos(plan(1, 0, 0))).toBe('El día de la factura');
    expect(textoDeVencimientos(plan(1, 30, 0))).toBe('A 30 días de la factura');
    expect(textoDeVencimientos(plan(1, 1, 0))).toBe('A 1 día de la factura');
  });

  it('varias cuotas: enumera los días de cada vencimiento', () => {
    expect(textoDeVencimientos(plan(3, 30, 30))).toBe('A 30, 60 y 90 días de la factura');
    expect(textoDeVencimientos(plan(2, 15, 15))).toBe('A 15 y 30 días de la factura');
    expect(textoDeVencimientos(plan(3, 0, 30))).toBe('El día de la factura y a 30 y 60 días');
  });

  it('con más de seis cuotas resume el rango y la frecuencia', () => {
    expect(textoDeVencimientos(plan(12, 30, 30))).toBe(
      'De 30 a 360 días de la factura, cada 30 días',
    );
    expect(textoDeVencimientos(plan(36, 0, 365))).toBe(
      'Desde el día de la factura hasta 12.775 días después, cada 365 días',
    );
  });

  it('nombra los días en singular y con separador de miles', () => {
    expect(textoDeDias(1)).toBe('1 día');
    expect(textoDeDias(0)).toBe('0 días');
    expect(textoDeDias(1080)).toBe('1.080 días');
  });
});
