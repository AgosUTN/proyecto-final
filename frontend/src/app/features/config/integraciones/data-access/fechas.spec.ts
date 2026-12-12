import { fechaBreve } from './fechas';

describe('fechaBreve', () => {
  const ahora = new Date('2026-12-12T17:00:00.000Z'); // 14:00 en Argentina

  it('muestra «Hoy» con la hora de Argentina para una fecha del día', () => {
    expect(fechaBreve('2026-12-12T16:42:00.000Z', ahora)).toBe('Hoy, 13:42');
  });

  it('muestra la fecha completa para otro día, según el calendario de Argentina', () => {
    expect(fechaBreve('2026-12-12T02:30:00.000Z', ahora)).toBe('11/12/2026 23:30');
  });
});
