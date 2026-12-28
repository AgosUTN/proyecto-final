import { estadoDeAutorizacion } from './estados';

describe('Estado de la autorización de ARCA', () => {
  it('el comprobante que no se presenta ante ARCA no requiere autorización', () => {
    expect(estadoDeAutorizacion(null)).toEqual({
      texto: 'No requiere autorización',
      tono: 'neutro',
    });
  });

  it('el comprobante con CAE o CAEA está autorizado', () => {
    expect(estadoDeAutorizacion('CAE')).toEqual({ texto: 'Autorizado por ARCA', tono: 'exito' });
    expect(estadoDeAutorizacion('CAEA')).toEqual({ texto: 'Autorizado por ARCA', tono: 'exito' });
  });

  it('el comprobante sin autorización está pendiente o, si ARCA informó un motivo, rechazado', () => {
    expect(estadoDeAutorizacion('SIN_AUTORIZACION')).toEqual({
      texto: 'Pendiente de autorización',
      tono: 'adv',
    });
    expect(estadoDeAutorizacion('SIN_AUTORIZACION', '10015: El campo DocNro es inválido')).toEqual({
      texto: 'Rechazado por ARCA',
      tono: 'error',
    });
  });
});
