import { describe, expect, it } from 'vitest';
import { textoDeDias, textoDeVencimientos } from '../src/modules/condiciones-pago/condiciones-pago.vencimientos';

const plan = (cantidadCuotas: number, diasPrimeraCuota: number, diasEntreCuotas: number) => ({
  cantidadCuotas,
  diasPrimeraCuota,
  diasEntreCuotas,
});

describe('Texto de los vencimientos de una condición de pago', () => {
  it('enumera los vencimientos contados desde la factura', () => {
    expect(textoDeVencimientos(plan(3, 30, 30))).toBe('A 30, 60 y 90 días de la factura');
    expect(textoDeVencimientos(plan(1, 30, 0))).toBe('A 30 días de la factura');
    expect(textoDeVencimientos(plan(1, 1, 0))).toBe('A 1 día de la factura');
  });

  it('distingue el día de la factura', () => {
    expect(textoDeVencimientos(plan(1, 0, 0))).toBe('El día de la factura');
    expect(textoDeVencimientos(plan(3, 0, 30))).toBe('El día de la factura y a 30 y 60 días');
  });

  it('con más de seis cuotas resume el rango y la frecuencia', () => {
    expect(textoDeVencimientos(plan(12, 30, 30))).toBe('De 30 a 360 días de la factura, cada 30 días');
    expect(textoDeVencimientos(plan(12, 0, 7))).toBe('Desde el día de la factura hasta 77 días después, cada 7 días');
  });

  it('nombra los días en singular y con separador de miles', () => {
    expect(textoDeDias(1)).toBe('1 día');
    expect(textoDeDias(1000)).toBe('1.000 días');
  });
});
