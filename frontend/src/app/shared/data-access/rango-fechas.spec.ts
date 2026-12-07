import { PageQuery } from './page-query';
import { conInstantes, diaSiguiente, rangoInvalido } from './rango-fechas';

const consulta = (filtros: Record<string, string>): PageQuery => ({
  pagina: 1,
  tamanio: 25,
  filtros,
});

describe('rango de fechas de un listado', () => {
  it('diaSiguiente: pasa de mes y de año', () => {
    expect(diaSiguiente('2026-11-14')).toBe('2026-11-15');
    expect(diaSiguiente('2026-11-30')).toBe('2026-12-01');
    expect(diaSiguiente('2026-12-31')).toBe('2027-01-01');
  });

  it('rangoInvalido: solo cuando la fecha final es anterior a la inicial', () => {
    expect(rangoInvalido(consulta({ desde: '2026-11-30', hasta: '2026-11-01' }))).toBe(true);
    expect(rangoInvalido(consulta({ desde: '2026-11-01', hasta: '2026-11-01' }))).toBe(false);
    expect(rangoInvalido(consulta({ desde: '2026-11-01' }))).toBe(false);
    expect(rangoInvalido(consulta({}))).toBe(false);
  });

  it('conInstantes: convierte los días a instantes de Argentina e incluye el último día', () => {
    const resultado = conInstantes(
      consulta({ desde: '2026-11-01', hasta: '2026-11-30', estado: 'PENDIENTE' }),
    );

    expect(resultado.filtros).toEqual({
      desde: '2026-11-01T00:00:00-03:00',
      hasta: '2026-12-01T00:00:00-03:00',
      estado: 'PENDIENTE',
    });
  });

  it('conInstantes: no modifica la consulta original ni agrega filtros ausentes', () => {
    const original = consulta({ desde: '2026-11-01' });
    const resultado = conInstantes(original);

    expect(original.filtros).toEqual({ desde: '2026-11-01' });
    expect(resultado.filtros).toEqual({ desde: '2026-11-01T00:00:00-03:00' });
  });
});
