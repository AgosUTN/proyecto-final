import {
  esModificable,
  hoyEnArgentina,
  textoDeAlcance,
  textoDeCantidad,
  textoDeValor,
  textoDeVigencia,
} from './descuentos';

describe('Textos de un descuento', () => {
  it('formatea el valor según el tipo', () => {
    expect(textoDeValor({ tipoDescuento: 'PORCENTAJE', valor: 12.5 })).toBe('12,5 %');
    expect(textoDeValor({ tipoDescuento: 'FIJO_MONTO', valor: 1500 })).toBe('$1.500 por unidad');
  });

  it('nombra el alcance', () => {
    expect(textoDeAlcance({ aplicableA: 'TODA_TIENDA', alcance: null })).toBe('Toda la tienda');
    expect(textoDeAlcance({ aplicableA: 'CATEGORIA', alcance: 'Cristalería' })).toBe('Cristalería');
  });

  it('expresa la cantidad mínima y la vigencia', () => {
    expect(textoDeCantidad(1)).toBe('Desde 1 unidad');
    expect(textoDeCantidad(12)).toBe('Desde 12 unidades');
    expect(textoDeVigencia({ fechaInicio: '2026-12-01', fechaFin: '2026-12-31' })).toBe(
      '01/12/2026 al 31/12/2026',
    );
    expect(textoDeVigencia({ fechaInicio: '2026-12-14', fechaFin: '2026-12-14' })).toBe(
      '14/12/2026',
    );
  });

  it('solo los programados y vigentes se modifican', () => {
    expect(esModificable({ estado: 'VIGENTE' })).toBe(true);
    expect(esModificable({ estado: 'PROGRAMADO' })).toBe(true);
    expect(esModificable({ estado: 'FINALIZADO' })).toBe(false);
    expect(esModificable({ estado: 'CANCELADO' })).toBe(false);
  });

  it('toma el día de hoy en la zona de Argentina', () => {
    expect(hoyEnArgentina(new Date('2026-12-11T02:00:00Z'))).toBe('2026-12-10');
    expect(hoyEnArgentina(new Date('2026-12-11T03:00:00Z'))).toBe('2026-12-11');
  });
});
