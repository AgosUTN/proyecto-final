import { textoFrecuencia } from './tiendanube.secciones';
import { FRECUENCIAS } from './pages/configuracion-page';

describe('Frecuencia de la sincronización con Tiendanube', () => {
  it('se expresa en minutos, en horas o una vez por día', () => {
    expect(FRECUENCIAS.map((f) => textoFrecuencia(f.valor))).toEqual([
      'cada minuto',
      'cada 5 minutos',
      'cada 15 minutos',
      'cada 30 minutos',
      'cada hora',
      'cada 2 horas',
      'cada 4 horas',
      'cada 8 horas',
      'una vez por día',
    ]);
  });
});
