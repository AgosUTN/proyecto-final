import { estadosDeCompromiso } from './estados';

describe('estadosDeCompromiso', () => {
  const textos = (
    estado: 'PENDIENTE' | 'PAGADO' | 'EN_RECLAMO',
    vencido = false,
    porVencer = false,
  ) => estadosDeCompromiso({ estado, vencido, porVencer }).map((e) => e.texto);

  it('infiere vencido y por vencer, que acompañan al reclamo', () => {
    expect(textos('PENDIENTE')).toEqual(['Pendiente']);
    expect(textos('PENDIENTE', false, true)).toEqual(['Por vencer']);
    expect(textos('PENDIENTE', true)).toEqual(['Vencido']);
    expect(textos('EN_RECLAMO', true)).toEqual(['En reclamo', 'Vencido']);
    expect(textos('PAGADO')).toEqual(['Pagado']);
  });
});
