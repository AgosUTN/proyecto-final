import {
  atributosDe,
  cantidadConSigno,
  diferenciaDeAjuste,
  inicioDelDia,
  selloDeNivel,
} from './movimientos';

describe('Movimientos de stock', () => {
  it('muestra la cantidad con su signo', () => {
    expect(cantidadConSigno(12)).toBe('+12');
    expect(cantidadConSigno(-2)).toBe('−2');
    expect(cantidadConSigno(1500)).toBe('+1.500');
  });

  it('calcula la diferencia de cada forma de ajuste', () => {
    expect(diferenciaDeAjuste('AJUSTE_INVENTARIO', 'DIFERENCIA', -3, 10)).toBe(-3);
    expect(diferenciaDeAjuste('AJUSTE_INVENTARIO', 'CONTEO', 7, 4)).toBe(3);
    expect(diferenciaDeAjuste('AJUSTE_INVENTARIO', 'CONTEO', 1, 4)).toBe(-3);
    expect(diferenciaDeAjuste('PERDIDA', 'DIFERENCIA', 2, 4)).toBe(-2);
  });

  it('une los atributos presentes de la variante', () => {
    expect(atributosDe({ color: 'Ámbar', material: null, tamanio: '350 ml' })).toBe('Ámbar · 350 ml');
    expect(atributosDe({ color: null, material: null, tamanio: null })).toBe('');
  });

  it('elige el sello según el nivel', () => {
    expect(selloDeNivel('SIN_STOCK')).toEqual({ texto: 'Sin stock', tono: 'error' });
    expect(selloDeNivel('BAJO')).toEqual({ texto: 'Stock bajo', tono: 'adv' });
    expect(selloDeNivel(null)).toEqual({ texto: 'Con stock', tono: 'exito' });
  });

  it('convierte un día en el inicio de ese día, o del siguiente, en Argentina', () => {
    expect(inicioDelDia('2026-11-30')).toBe('2026-11-30T00:00:00-03:00');
    expect(inicioDelDia('2026-12-31', true)).toBe('2027-01-01T00:00:00-03:00');
  });
});
