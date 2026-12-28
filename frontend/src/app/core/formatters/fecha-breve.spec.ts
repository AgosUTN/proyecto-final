import { fechaBreve } from './fecha-breve';

describe('fechaBreve', () => {
  const ahora = new Date('2026-12-12T17:00:00.000Z'); // 14:00 en Argentina

  it('muestra «Hoy» con la hora de Argentina para una fecha del día', () => {
    expect(fechaBreve('2026-12-12T16:42:00.000Z', ahora)).toBe('Hoy, 13:42');
  });

  it('muestra «Ayer» para el día anterior, según el calendario de Argentina', () => {
    expect(fechaBreve('2026-12-12T02:30:00.000Z', ahora)).toBe('Ayer, 23:30');
  });

  it('muestra la fecha completa para un día anterior a ayer', () => {
    expect(fechaBreve('2026-12-10T21:05:00.000Z', ahora)).toBe('10/12/2026 18:05');
  });

  it('reconoce el día anterior al primero del mes', () => {
    expect(fechaBreve('2026-11-30T15:00:00.000Z', new Date('2026-12-01T15:00:00.000Z'))).toBe(
      'Ayer, 12:00',
    );
  });
});
