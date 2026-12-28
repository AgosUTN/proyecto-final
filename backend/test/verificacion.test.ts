import { beforeEach, describe, expect, it, vi } from 'vitest';
import { correoSimulado, correosSimulados, vaciarCorreosSimulados } from '../src/modules/correo/correo-simulado';
import type { Usuario } from '../src/modules/usuarios/usuario.entity';
import { CodigoVerificacion, PropositoCodigo } from '../src/modules/verificacion/codigo-verificacion.entity';
import { enmascararCorreo, verificacionService } from '../src/modules/verificacion/verificacion.service';
import { usarContextoDePrueba } from './apoyo/contexto';
import { codigoDelCorreo, codigoDistintoDe, envejecerCodigos, ultimoCorreo } from './apoyo/cuenta';
import { crearUsuario } from './apoyo/datos';

const { CAMBIO_CONTRASENA, INICIO_SESION } = PropositoCodigo;

describe('Códigos de verificación (decisiones de implementación, CODIGO_VERIFICACION)', () => {
  const contexto = usarContextoDePrueba();
  let usuario: Usuario;

  beforeEach(async () => {
    vaciarCorreosSimulados();
    usuario = await crearUsuario(contexto.orm);
  });

  const emitir = (proposito = CAMBIO_CONTRASENA, destinatario = usuario) =>
    contexto.enContexto(() => verificacionService.emitir(destinatario, proposito));
  const verificar = (codigo: string, proposito = CAMBIO_CONTRASENA, titular = usuario) =>
    contexto.enContexto(() => verificacionService.verificar(titular, proposito, codigo));
  const registros = () => contexto.orm.em.fork().find(CodigoVerificacion, {});

  it('envía al correo electrónico del usuario un código de 6 dígitos y guarda solo su hash', async () => {
    await emitir();

    const correo = ultimoCorreo();
    expect(correo.para).toBe('prueba@prueba.test');
    expect(correo.asunto).toBe('Código de verificación');
    expect(correo.texto).toContain('cambiar la contraseña con la cuenta «prueba»');
    const codigo = codigoDelCorreo();
    expect(codigo).toMatch(/^\d{6}$/);

    const [registro] = await registros();
    expect(registro.hashCodigo).toMatch(/^[0-9a-f]{64}$/);
    expect(registro.hashCodigo).not.toContain(codigo);
    const vigencia = registro.vence.getTime() - registro.emitido.getTime();
    expect(vigencia).toBe(10 * 60_000);
  });

  it('acepta el código una sola vez', async () => {
    await emitir();
    const codigo = codigoDelCorreo();
    expect(await verificar(codigo)).toBe(true);
    expect(await verificar(codigo)).toBe(false);
  });

  it('rechaza un código incorrecto y uno vencido', async () => {
    await emitir();
    const codigo = codigoDelCorreo();
    expect(await verificar(codigoDistintoDe(codigo))).toBe(false);

    await envejecerCodigos(contexto.orm, 11);
    expect(await verificar(codigo)).toBe(false);
  });

  it('después de 5 intentos fallidos, el código deja de servir', async () => {
    await emitir();
    const codigo = codigoDelCorreo();
    for (let intento = 1; intento <= 5; intento++) {
      expect(await verificar(codigoDistintoDe(codigo))).toBe(false);
    }
    expect((await registros())[0].intentos).toBe(5);
    expect(await verificar(codigo)).toBe(false);
  });

  it('el código solo sirve para el propósito y el usuario con los que se emitió', async () => {
    const otro = await crearUsuario(contexto.orm, { nombreUsuario: 'otro' });
    await emitir(CAMBIO_CONTRASENA);
    const codigo = codigoDelCorreo();
    await emitir(INICIO_SESION);
    await emitir(CAMBIO_CONTRASENA, otro);

    expect(await verificar(codigo, INICIO_SESION)).toBe(false);
    expect(await verificar(codigo, CAMBIO_CONTRASENA, otro)).toBe(false);
    expect(await verificar(codigo, CAMBIO_CONTRASENA)).toBe(true);
  });

  it('exige un minuto entre dos envíos y el código nuevo reemplaza al anterior', async () => {
    await emitir();
    const primero = codigoDelCorreo();
    await expect(emitir()).rejects.toMatchObject({ status: 429, code: 'CODIGO_ENVIO_RECIENTE' });
    expect(correosSimulados()).toHaveLength(1);

    await envejecerCodigos(contexto.orm, 2);
    await emitir();
    const segundo = codigoDelCorreo();
    expect(await registros()).toHaveLength(1);
    if (primero !== segundo) expect(await verificar(primero)).toBe(false);
    expect(await verificar(segundo)).toBe(true);
  });

  it('si el correo no puede enviarse, responde 503 y descarta el código', async () => {
    const envio = vi.spyOn(correoSimulado, 'enviar').mockRejectedValueOnce(new Error('Servidor de correo caído'));
    await expect(emitir()).rejects.toMatchObject({ status: 503, code: 'CORREO_NO_DISPONIBLE' });
    envio.mockRestore();

    expect(await registros()).toHaveLength(0);
    await emitir();
    expect(await verificar(codigoDelCorreo())).toBe(true);
  });

  it('los códigos de un usuario se eliminan con él', async () => {
    await emitir();
    const em = contexto.orm.em.fork();
    await em.nativeDelete('Usuario', { id: usuario.id });
    expect(await registros()).toHaveLength(0);
  });

  it('muestra el destino del código con la parte local oculta', () => {
    expect(enmascararCorreo('bruno@empresa.com')).toBe('br•••@empresa.com');
    expect(enmascararCorreo('a@empresa.com')).toBe('a•••@empresa.com');
  });
});
