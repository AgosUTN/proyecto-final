import { domicilioDe, localidadDe, localidadYProvincia } from './direccion';

const DIRECCION = {
  calle: 'San Martín',
  numero: '1450',
  piso: '3',
  departamento: 'B',
  codigoPostal: '2000',
  localidad: 'Rosario',
  provincia: 'SANTA_FE' as const,
};

describe('dirección', () => {
  it('reúne la calle, el número, el piso y el departamento', () => {
    expect(domicilioDe(DIRECCION)).toBe('San Martín 1450, piso 3, departamento B');
  });

  it('omite el piso y el departamento que no se informaron', () => {
    expect(domicilioDe({ ...DIRECCION, piso: null, departamento: null })).toBe('San Martín 1450');
  });

  it('reúne el código postal, la localidad y la provincia', () => {
    expect(localidadDe(DIRECCION)).toBe('2000 Rosario, Santa Fe');
    expect(
      localidadYProvincia('Ciudad Autónoma de Buenos Aires', 'CIUDAD_AUTONOMA_DE_BUENOS_AIRES'),
    ).toBe('Ciudad Autónoma de Buenos Aires');
  });
});
