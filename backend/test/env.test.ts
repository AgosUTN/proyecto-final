import { describe, expect, it } from 'vitest';
import { elegirBaseDeDatos } from '../src/config/env';

const LOCAL = { DB_HOST: 'mysql', DB_PORT: '3306', DB_NAME: 'local', DB_USER: 'usuario', DB_PASSWORD: 'clave' };
const COMPARTIDA = {
  COMPARTIDA_DB_HOST: 'servidor.compartido',
  COMPARTIDA_DB_PORT: '3307',
  COMPARTIDA_DB_NAME: 'compartida',
  COMPARTIDA_DB_USER: 'equipo',
  COMPARTIDA_DB_PASSWORD: 'otra',
  COMPARTIDA_DB_SSL_CA: 'certificado',
};

describe('elección de la base de datos', () => {
  it.each([undefined, '', 'local'])('con BASE_DE_DATOS %j usa la local, aunque la compartida esté configurada', (valor) => {
    expect(elegirBaseDeDatos({ ...LOCAL, ...COMPARTIDA, BASE_DE_DATOS: valor })).toMatchObject(LOCAL);
  });

  it('con «compartida» usa los datos de la base compartida', () => {
    expect(elegirBaseDeDatos({ ...LOCAL, ...COMPARTIDA, BASE_DE_DATOS: 'compartida' })).toMatchObject({
      DB_HOST: 'servidor.compartido',
      DB_PORT: '3307',
      DB_NAME: 'compartida',
      DB_USER: 'equipo',
      DB_PASSWORD: 'otra',
      DB_SSL_CA: 'certificado',
    });
  });

  it('la base local no usa SSL, aunque el entorno traiga un certificado', () => {
    expect(elegirBaseDeDatos({ ...LOCAL, ...COMPARTIDA, DB_SSL_CA: 'certificado' }).DB_SSL_CA).toBeUndefined();
  });

  it('con «compartida» incompleta no recurre a los datos de la local', () => {
    const entorno = elegirBaseDeDatos({ ...LOCAL, COMPARTIDA_DB_HOST: 'servidor', BASE_DE_DATOS: 'compartida' });
    expect(entorno.DB_NAME).toBeUndefined();
    expect(entorno.DB_PASSWORD).toBeUndefined();
  });
});
