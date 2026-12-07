import type { Express } from 'express';
import type { MikroORM } from '@mikro-orm/mysql';
import { generateSync } from 'otplib';
import request from 'supertest';
import { correosSimulados } from '../../src/modules/correo/correo-simulado';
import { Usuario } from '../../src/modules/usuarios/usuario.entity';
import { CodigoVerificacion } from '../../src/modules/verificacion/codigo-verificacion.entity';
import { CONTRASENA_DE_PRUEBA } from './datos';

/** Último correo que «envió» el servicio simulado. */
export function ultimoCorreo() {
  const mensaje = correosSimulados().at(-1);
  if (!mensaje) throw new Error('El servicio simulado no envió ningún correo.');
  return mensaje;
}

/** Código de verificación del último correo enviado. */
export function codigoDelCorreo(): string {
  const codigo = /Código de verificación: (\d{6})/.exec(ultimoCorreo().texto)?.[1];
  if (!codigo) throw new Error('El último correo no tiene un código de verificación.');
  return codigo;
}

/** Un código de 6 dígitos distinto del indicado. */
export function codigoDistintoDe(codigo: string): string {
  return codigo === '000000' ? '000001' : '000000';
}

/**
 * Código que muestra la aplicación de autenticador para esa clave. `intervalos` desplaza el reloj de a 30 segundos: un
 * código aceptado no vuelve a aceptarse, de modo que cada uso dentro de un caso pide el de un intervalo posterior.
 */
export function codigoDeLaAplicacion(clave: string, intervalos = 0): string {
  return generateSync({ secret: clave, epoch: Math.floor(Date.now() / 1000) + intervalos * 30 });
}

/**
 * Activa la verificación en dos pasos del usuario de la sesión con el código del intervalo anterior, para que el caso
 * pueda usar después el del intervalo en curso y el del siguiente. Devuelve la clave registrada en la aplicación.
 */
export async function activarAutenticador(app: Express, cookie: string[], contrasena = CONTRASENA_DE_PRUEBA) {
  const inicio = await request(app).post('/api/auth/autenticador/iniciar').set('Cookie', cookie).send({ contrasena });
  if (inicio.status !== 200) throw new Error(`No se pudo iniciar la activación: ${inicio.status}`);
  const clave = inicio.body.datos.clave as string;
  const activacion = await request(app)
    .post('/api/auth/autenticador/activar')
    .set('Cookie', cookie)
    .send({ codigo: codigoDeLaAplicacion(clave, -1) });
  if (activacion.status !== 200) throw new Error(`No se pudo activar el autenticador: ${activacion.status}`);
  return clave;
}

/** Deja el último código enviado como si se hubiera emitido hace `minutos`. */
export async function envejecerCodigos(orm: MikroORM, minutos: number): Promise<void> {
  const em = orm.em.fork();
  for (const registro of await em.find(CodigoVerificacion, {})) {
    registro.emitido = new Date(registro.emitido.getTime() - minutos * 60_000);
    registro.vence = new Date(registro.vence.getTime() - minutos * 60_000);
  }
  await em.flush();
}

/** Usuario tal como está guardado, con su contraseña y su clave del autenticador. */
export function usuarioGuardado(orm: MikroORM, nombreUsuario = 'prueba') {
  return orm.em
    .fork()
    .findOneOrFail(Usuario, { nombreUsuario }, { populate: ['hashContrasena', 'secretoAutenticador'] });
}
