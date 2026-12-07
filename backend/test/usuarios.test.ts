import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Rol } from '../src/modules/roles/rol.entity';
import { Usuario } from '../src/modules/usuarios/usuario.entity';
import { usuariosService } from '../src/modules/usuarios/usuarios.service';
import type { Permiso } from '../src/shared/auth/permisos';
import { usarContextoDePrueba, vaciarTablas } from './apoyo/contexto';
import { CONTRASENA_DE_PRUEBA, crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const RUTA = '/api/usuarios';
const CONTRASENA = 'Inicial.2026';

describe('Usuarios', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['usuarios:administrar']);
  });

  const conSesion = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', cookie);
  const crear = (body: Record<string, unknown>) => conSesion(request(contexto.app).post(RUTA)).send(body);
  const editar = (id: number, body: Record<string, unknown>) => conSesion(request(contexto.app).put(`${RUTA}/${id}`)).send(body);
  const eliminar = (id: number) => conSesion(request(contexto.app).delete(`${RUTA}/${id}`));
  const obtener = (id: number) => conSesion(request(contexto.app).get(`${RUTA}/${id}`));

  /** Crea un rol directamente en la base. */
  const crearRol = async (nombre: string, permisos: Permiso[] = ['ventas:registrar'], activo = true) => {
    const em = contexto.orm.em.fork();
    const rol = em.create(Rol, { nombre, descripcion: `Rol ${nombre}`, permisos, activo });
    await em.flush();
    return rol.id;
  };
  const crearPorApi = async (nombreUsuario: string, rolId: number) => {
    const { body, status } = await crear({ nombreUsuario, email: `${nombreUsuario}@bazar.test`, rolId, contrasena: CONTRASENA });
    expect(status).toBe(201);
    return body.datos as { id: number };
  };
  const idDe = async (nombreUsuario: string) =>
    (await contexto.orm.em.fork().findOneOrFail(Usuario, { nombreUsuario })).id;
  const rolDeLaSesion = async () => (await contexto.orm.em.fork().findOneOrFail(Usuario, { nombreUsuario: 'prueba' })).rol.id;

  describe('POST /api/usuarios', () => {
    it('RNS-USU-03: crea un empleado con la contraseña que define el administrador', async () => {
      const rolId = await crearRol('Ventas');
      const { body } = await crear({
        nombreUsuario: ' lucia.gomez ',
        email: ' Lucia.Gomez@Bazar.TEST ',
        rolId,
        contrasena: CONTRASENA,
      }).expect(201);
      expect(body).toEqual({
        datos: {
          id: expect.any(Number),
          nombreUsuario: 'lucia.gomez',
          email: 'lucia.gomez@bazar.test',
          rolId,
          rol: 'Ventas',
          rolActivo: true,
          activo: true,
          ultimoAcceso: null,
          autenticadorActivo: false,
          fechaCreacion: expect.any(String),
        },
      });
      await iniciarSesion(contexto.app, 'lucia.gomez', CONTRASENA);
    });

    it('RNS-USU-03: rechaza un nombre de usuario repetido, sin distinguir mayúsculas', async () => {
      const rolId = await crearRol('Ventas');
      const { body } = await crear({ nombreUsuario: 'PRUEBA', email: 'otro@bazar.test', rolId, contrasena: CONTRASENA }).expect(409);
      expect(body).toEqual({
        status: 409,
        code: 'USUARIO_NOMBRE_DUPLICADO',
        mensaje: 'Ya existe un usuario con ese nombre de usuario.',
        campos: { nombreUsuario: 'USUARIO_NOMBRE_DUPLICADO' },
      });
    });

    it('RNS-USU-03: rechaza un correo electrónico repetido', async () => {
      const rolId = await crearRol('Ventas');
      const { body } = await crear({ nombreUsuario: 'otro', email: 'PRUEBA@prueba.test', rolId, contrasena: CONTRASENA }).expect(409);
      expect(body).toMatchObject({ code: 'USUARIO_EMAIL_DUPLICADO', campos: { email: 'USUARIO_EMAIL_DUPLICADO' } });
    });

    it('RNS-USU-03: la contraseña es obligatoria y tiene entre 8 y 72 caracteres', async () => {
      const rolId = await crearRol('Ventas');
      const base = { nombreUsuario: 'nuevo', email: 'nuevo@bazar.test', rolId };
      expect((await crear(base).expect(400)).body.campos).toEqual({ contrasena: 'REQUERIDO' });
      expect((await crear({ ...base, contrasena: 'corta' }).expect(400)).body.campos).toEqual({ contrasena: 'DEMASIADO_CORTO' });
      expect((await crear({ ...base, contrasena: 'x'.repeat(73) }).expect(400)).body.campos).toEqual({
        contrasena: 'DEMASIADO_LARGO',
      });
    });

    it('valida el formato del nombre de usuario y del correo electrónico', async () => {
      const rolId = await crearRol('Ventas');
      const { body } = await crear({ nombreUsuario: 'con espacio', email: 'sin-arroba', rolId, contrasena: CONTRASENA }).expect(400);
      expect(body.campos).toEqual({ nombreUsuario: 'FORMATO_INVALIDO', email: 'FORMATO_INVALIDO' });
    });

    it('rechaza asignar un rol inactivo y responde 404 ante un rol inexistente', async () => {
      const rolId = await crearRol('Antiguo', ['panel:leer'], false);
      const { body } = await crear({ nombreUsuario: 'nuevo', email: 'nuevo@bazar.test', rolId, contrasena: CONTRASENA }).expect(409);
      expect(body).toMatchObject({ code: 'USUARIO_ROL_INACTIVO', campos: { rolId: 'USUARIO_ROL_INACTIVO' } });
      await crear({ nombreUsuario: 'nuevo', email: 'nuevo@bazar.test', rolId: 9999, contrasena: CONTRASENA }).expect(404);
    });
  });

  describe('GET /api/usuarios', () => {
    let ventas: number;

    beforeEach(async () => {
      ventas = await crearRol('Ventas');
      await crearPorApi('vendedor1', ventas);
      const baja = await crearPorApi('vendedor2', ventas);
      await contexto.orm.em.fork().nativeUpdate(Usuario, { id: baja.id }, { activo: false });
    });

    const listar = (query = '') => conSesion(request(contexto.app).get(`${RUTA}${query}`)).expect(200);

    it('lista los usuarios activos con su rol y su último acceso', async () => {
      const { body } = await listar();
      expect(body).toMatchObject({ total: 2, pagina: 1, tamanio: 25 });
      expect(body.datos[0]).toEqual({
        id: expect.any(Number),
        nombreUsuario: 'prueba',
        email: 'prueba@prueba.test',
        rolId: expect.any(Number),
        rol: 'Rol de prueba',
        activo: true,
        ultimoAcceso: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        autenticadorActivo: false,
      });
      expect(body.datos[1]).toMatchObject({ nombreUsuario: 'vendedor1', rol: 'Ventas', ultimoAcceso: null });
    });

    it('incluye los inactivos, filtra por rol y busca por correo electrónico', async () => {
      expect((await listar('?incluirInactivos=true')).body.total).toBe(3);
      expect((await listar(`?rolId=${ventas}&incluirInactivos=true`)).body.total).toBe(2);
      expect((await listar('?q=vendedor1@')).body.datos.map((u: { nombreUsuario: string }) => u.nombreUsuario)).toEqual([
        'vendedor1',
      ]);
    });

    it('ordena por último acceso y rechaza columnas fuera de la lista blanca', async () => {
      const { body } = await listar('?orden=ultimoAcceso&direccion=desc');
      expect(body.datos[0].nombreUsuario).toBe('prueba');
      await conSesion(request(contexto.app).get(`${RUTA}?orden=hashContrasena`)).expect(400);
    });

    it('nunca expone la contraseña ni su hash', async () => {
      const { body } = await listar();
      const id = body.datos[1].id;
      const detalle = await obtener(id).expect(200);
      expect(JSON.stringify([body, detalle.body])).not.toMatch(/hash|contrasena/i);
    });
  });

  describe('PUT /api/usuarios/:id', () => {
    it('actualiza nombre de usuario, correo electrónico y rol', async () => {
      const ventas = await crearRol('Ventas');
      const deposito = await crearRol('Depósito', ['stock:leer']);
      const usuario = await crearPorApi('vendedor', ventas);
      const { body } = await editar(usuario.id, { nombreUsuario: 'operario', email: 'operario@bazar.test', rolId: deposito }).expect(200);
      expect(body.datos).toMatchObject({ nombreUsuario: 'operario', email: 'operario@bazar.test', rolId: deposito, rol: 'Depósito' });
      await iniciarSesion(contexto.app, 'operario', CONTRASENA);
    });

    it('RNS-USU-03: rechaza el correo electrónico de otro usuario y admite conservar el propio', async () => {
      const ventas = await crearRol('Ventas');
      const usuario = await crearPorApi('vendedor', ventas);
      await editar(usuario.id, { nombreUsuario: 'vendedor', email: 'vendedor@bazar.test', rolId: ventas }).expect(200);
      const { body } = await editar(usuario.id, { nombreUsuario: 'vendedor', email: 'prueba@prueba.test', rolId: ventas }).expect(409);
      expect(body.code).toBe('USUARIO_EMAIL_DUPLICADO');
    });

    it('rechaza cambiar a un rol inactivo, pero conserva el rol inactivo actual al editar otros datos', async () => {
      const antiguo = await crearRol('Antiguo', ['panel:leer'], false);
      const ventas = await crearRol('Ventas');
      const usuario = await crearPorApi('vendedor', ventas);
      const { body } = await editar(usuario.id, { nombreUsuario: 'vendedor', email: 'vendedor@bazar.test', rolId: antiguo }).expect(409);
      expect(body.code).toBe('USUARIO_ROL_INACTIVO');

      const em = contexto.orm.em.fork();
      await em.nativeUpdate(Usuario, { id: usuario.id }, { activo: false, rol: antiguo });
      await editar(usuario.id, { nombreUsuario: 'vendedor', email: 'nuevo@bazar.test', rolId: antiguo }).expect(200);
    });

    it('rechaza que el último administrador se asigne un rol sin permiso para administrar usuarios', async () => {
      const ventas = await crearRol('Ventas');
      const id = await idDe('prueba');
      const { body } = await editar(id, { nombreUsuario: 'prueba', email: 'prueba@prueba.test', rolId: ventas }).expect(409);
      expect(body).toEqual({
        status: 409,
        code: 'USUARIO_ULTIMO_ADMINISTRADOR',
        mensaje:
          'La operación dejaría al sistema sin usuarios activos con permiso para administrar usuarios y no puede realizarse.',
      });
    });

    it('permite quitar el permiso de administrar a un usuario si queda otro administrador activo', async () => {
      const ventas = await crearRol('Ventas');
      const otro = await crearPorApi('gerente', await rolDeLaSesion());
      await editar(otro.id, { nombreUsuario: 'gerente', email: 'gerente@bazar.test', rolId: ventas }).expect(200);
    });

    it('responde 404 NO_ENCONTRADO si el usuario no existe', async () => {
      await editar(9999, { nombreUsuario: 'x', email: 'x@bazar.test', rolId: await rolDeLaSesion() }).expect(404);
    });
  });

  describe('DELETE /api/usuarios/:id', () => {
    it('rechaza que un usuario elimine su propia cuenta', async () => {
      const { body } = await eliminar(await idDe('prueba')).expect(409);
      expect(body).toEqual({
        status: 409,
        code: 'USUARIO_PROPIO',
        mensaje: 'Un usuario no puede desactivar su propia cuenta.',
      });
    });

    it('aplica baja física a un usuario que nunca inició sesión', async () => {
      const usuario = await crearPorApi('vendedor', await crearRol('Ventas'));
      await eliminar(usuario.id).expect(200, { datos: { baja: 'fisica' } });
      await obtener(usuario.id).expect(404);
    });

    it('aplica baja lógica a un usuario que inició sesión, que pierde el acceso de inmediato', async () => {
      const usuario = await crearPorApi('vendedor', await crearRol('Ventas'));
      const sesionVendedor = await iniciarSesion(contexto.app, 'vendedor', CONTRASENA);

      await eliminar(usuario.id).expect(200, { datos: { baja: 'logica' } });
      expect((await obtener(usuario.id).expect(200)).body.datos.activo).toBe(false);
      await request(contexto.app).get('/api/auth/me').set('Cookie', sesionVendedor).expect(401);
      const login = await request(contexto.app).post('/api/auth/login').send({ nombreUsuario: 'vendedor', contrasena: CONTRASENA });
      expect(login.body.code).toBe('CREDENCIALES_INVALIDAS');
    });

    it('rechaza dar de baja al último usuario activo con permiso para administrar usuarios', async () => {
      await vaciarTablas(contexto.orm);
      const unico = await crearUsuario(contexto.orm, { nombreUsuario: 'unico', permisos: ['usuarios:administrar'] });
      await expect(contexto.enContexto(() => usuariosService.eliminar(unico.id, 9999))).rejects.toMatchObject({
        code: 'USUARIO_ULTIMO_ADMINISTRADOR',
      });
    });
  });

  describe('POST /api/usuarios/:id/reactivar', () => {
    it('vuelve a activar un usuario dado de baja lógica', async () => {
      const usuario = await crearPorApi('vendedor', await crearRol('Ventas'));
      await contexto.orm.em.fork().nativeUpdate(Usuario, { id: usuario.id }, { activo: false });
      const { body } = await conSesion(request(contexto.app).post(`${RUTA}/${usuario.id}/reactivar`)).expect(200);
      expect(body.datos.activo).toBe(true);
      await iniciarSesion(contexto.app, 'vendedor', CONTRASENA);
    });

    it('rechaza reactivar un usuario cuyo rol está inactivo', async () => {
      const usuario = await crearPorApi('vendedor', await crearRol('Ventas'));
      const em = contexto.orm.em.fork();
      await em.nativeUpdate(Usuario, { id: usuario.id }, { activo: false });
      await em.nativeUpdate(Rol, { nombre: 'Ventas' }, { activo: false });
      const { body } = await conSesion(request(contexto.app).post(`${RUTA}/${usuario.id}/reactivar`)).expect(409);
      expect(body.code).toBe('USUARIO_ROL_INACTIVO');
    });
  });

  describe('POST /api/usuarios/:id/restablecer-contrasena', () => {
    it('RNS-USU-03: el administrador define una nueva contraseña y la anterior deja de valer', async () => {
      const usuario = await crearPorApi('vendedor', await crearRol('Ventas'));
      await conSesion(request(contexto.app).post(`${RUTA}/${usuario.id}/restablecer-contrasena`))
        .send({ contrasena: 'Nueva.Clave.2026' })
        .expect(200);
      await iniciarSesion(contexto.app, 'vendedor', 'Nueva.Clave.2026');
      const anterior = await request(contexto.app).post('/api/auth/login').send({ nombreUsuario: 'vendedor', contrasena: CONTRASENA });
      expect(anterior.status).toBe(401);
    });

    it('cierra las sesiones que el usuario tenía iniciadas', async () => {
      const usuario = await crearPorApi('vendedor', await crearRol('Ventas'));
      const sesionAnterior = await iniciarSesion(contexto.app, 'vendedor', CONTRASENA);
      await request(contexto.app).get('/api/auth/me').set('Cookie', sesionAnterior).expect(200);

      await conSesion(request(contexto.app).post(`${RUTA}/${usuario.id}/restablecer-contrasena`))
        .send({ contrasena: 'Nueva.Clave.2026' })
        .expect(200);

      const { body } = await request(contexto.app).get('/api/auth/me').set('Cookie', sesionAnterior).expect(401);
      expect(body.code).toBe('SESION_INVALIDA');
      const sesionNueva = await iniciarSesion(contexto.app, 'vendedor', 'Nueva.Clave.2026');
      await request(contexto.app).get('/api/auth/me').set('Cookie', sesionNueva).expect(200);
    });

    it('valida la nueva contraseña', async () => {
      const id = await idDe('prueba');
      const { body } = await conSesion(request(contexto.app).post(`${RUTA}/${id}/restablecer-contrasena`))
        .send({ contrasena: '123' })
        .expect(400);
      expect(body.campos).toEqual({ contrasena: 'DEMASIADO_CORTO' });
      await iniciarSesion(contexto.app, 'prueba', CONTRASENA_DE_PRUEBA);
    });
  });

  describe('Acceso', () => {
    it('responde 401 SESION_INVALIDA sin sesión', async () => {
      const { body } = await request(contexto.app).get(RUTA).expect(401);
      expect(body.code).toBe('SESION_INVALIDA');
    });

    it('responde 403 SIN_PERMISO sin el permiso usuarios:administrar', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:registrar'] });
      const otra = await iniciarSesion(contexto.app, 'vendedor');
      const { body } = await request(contexto.app).get(RUTA).set('Cookie', otra).expect(403);
      expect(body.code).toBe('SIN_PERMISO');
    });
  });
});
