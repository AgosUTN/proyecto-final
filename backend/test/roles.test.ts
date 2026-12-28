import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Rol } from '../src/modules/roles/rol.entity';
import { Usuario } from '../src/modules/usuarios/usuario.entity';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const RUTA = '/api/roles';

describe('Roles', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['usuarios:administrar']);
  });

  const crear = (body: Record<string, unknown>) => request(contexto.app).post(RUTA).set('Cookie', cookie).send(body);
  const editar = (id: number, body: Record<string, unknown>) =>
    request(contexto.app).put(`${RUTA}/${id}`).set('Cookie', cookie).send(body);
  const eliminar = (id: number) => request(contexto.app).delete(`${RUTA}/${id}`).set('Cookie', cookie);
  const crearRol = async (nombre: string, permisos: string[] = ['stock:leer']) => {
    const respuesta = await crear({ nombre, descripcion: `Rol ${nombre}`, permisos });
    expect(respuesta.status).toBe(201);
    return respuesta.body.datos as { id: number };
  };
  /** Agrega al rol un usuario con el estado indicado. */
  const agregarUsuario = async (rolId: number, nombreUsuario: string, activo = true) => {
    const em = contexto.orm.em.fork();
    em.create(Usuario, {
      nombreUsuario,
      email: `${nombreUsuario}@prueba.test`,
      hashContrasena: null,
      activo,
      rol: em.getReference(Rol, rolId),
    });
    await em.flush();
  };
  /** Rol del usuario de la sesión (`prueba`), creado por `sesionCon`. */
  const rolDeLaSesion = async () => (await contexto.orm.em.fork().findOneOrFail(Usuario, { nombreUsuario: 'prueba' })).rol.id;

  describe('POST /api/roles', () => {
    it('crea un rol con sus permisos en el orden del catálogo y sin repetidos', async () => {
      const { body } = await crear({
        nombre: '  Vendedor ',
        descripcion: 'Registra ventas en el mostrador',
        permisos: ['ventas:registrar', 'panel:leer', 'ventas:registrar'],
      }).expect(201);
      expect(body).toEqual({
        datos: {
          id: expect.any(Number),
          nombre: 'Vendedor',
          descripcion: 'Registra ventas en el mostrador',
          permisos: ['panel:leer', 'ventas:registrar'],
          cantidadPermisos: 2,
          usuariosActivos: 0,
          activo: true,
        },
      });
    });

    it('rechaza un nombre repetido, sin distinguir mayúsculas ni tildes', async () => {
      await crearRol('Depósito');
      const { body } = await crear({ nombre: 'DEPOSITO', descripcion: 'Otro', permisos: ['stock:leer'] }).expect(409);
      expect(body).toEqual({
        status: 409,
        code: 'ROL_NOMBRE_DUPLICADO',
        mensaje: 'Ya existe un rol con ese nombre.',
        campos: { nombre: 'ROL_NOMBRE_DUPLICADO' },
      });
    });

    it('rechaza permisos fuera del catálogo y exige al menos uno', async () => {
      const desconocido = await crear({ nombre: 'Otro', descripcion: 'x', permisos: ['stock:borrar'] }).expect(400);
      expect(desconocido.body.campos).toEqual({ 'permisos.0': 'VALOR_NO_PERMITIDO' });
      const vacio = await crear({ nombre: 'Otro', descripcion: 'x', permisos: [] }).expect(400);
      expect(vacio.body.campos).toEqual({ permisos: 'DEMASIADO_CORTO' });
    });

    it('valida el body', async () => {
      const { body } = await crear({ nombre: '', activo: false }).expect(400);
      expect(body.campos).toEqual({
        nombre: 'DEMASIADO_CORTO',
        descripcion: 'REQUERIDO',
        permisos: 'REQUERIDO',
        activo: 'CAMPO_NO_PERMITIDO',
      });
    });
  });

  describe('GET /api/roles', () => {
    beforeEach(async () => {
      const cajero = await crearRol('Cajero', ['ventas:registrar', 'ventas:leer']);
      await agregarUsuario(cajero.id, 'cajero1');
      await agregarUsuario(cajero.id, 'cajero2');
      await agregarUsuario(cajero.id, 'cajero3', false);
      const antiguo = await crearRol('Antiguo');
      await contexto.orm.em.fork().nativeUpdate(Rol, { id: antiguo.id }, { activo: false });
    });

    const listar = (query = '') => request(contexto.app).get(`${RUTA}${query}`).set('Cookie', cookie).expect(200);

    it('informa la cantidad de permisos y de usuarios activos, y oculta los inactivos', async () => {
      const { body } = await listar();
      expect(body).toMatchObject({ total: 2, pagina: 1, tamanio: 25 });
      expect(body.datos[0]).toEqual({
        id: expect.any(Number),
        nombre: 'Cajero',
        cantidadPermisos: 2,
        usuariosActivos: 2,
        activo: true,
      });
      expect(body.datos[1]).toMatchObject({ nombre: 'Rol de prueba', usuariosActivos: 1 });
    });

    it('incluye los inactivos con incluirInactivos=true y busca por nombre', async () => {
      expect((await listar('?incluirInactivos=true')).body.total).toBe(3);
      expect((await listar('?q=caj')).body.datos.map((r: { nombre: string }) => r.nombre)).toEqual(['Cajero']);
    });

    it('obtiene el detalle de un rol y responde 404 si no existe', async () => {
      const id = (await listar('?q=Cajero')).body.datos[0].id;
      const { body } = await request(contexto.app).get(`${RUTA}/${id}`).set('Cookie', cookie).expect(200);
      expect(body.datos).toMatchObject({ permisos: ['ventas:registrar', 'ventas:leer'], usuariosActivos: 2 });
      await request(contexto.app).get(`${RUTA}/9999`).set('Cookie', cookie).expect(404);
    });
  });

  describe('PUT /api/roles/:id', () => {
    it('actualiza nombre, descripción y permisos, y admite conservar el propio nombre', async () => {
      const rol = await crearRol('Depósito');
      const { body } = await editar(rol.id, {
        nombre: 'Depósito',
        descripcion: 'Operario de depósito',
        permisos: ['stock:leer', 'stock:ajustar'],
      }).expect(200);
      expect(body.datos).toMatchObject({ descripcion: 'Operario de depósito', permisos: ['stock:leer', 'stock:ajustar'] });
    });

    it('rechaza el nombre de otro rol', async () => {
      await crearRol('Depósito');
      const ventas = await crearRol('Ventas');
      const { body } = await editar(ventas.id, { nombre: 'deposito', descripcion: 'x', permisos: ['stock:leer'] }).expect(409);
      expect(body.code).toBe('ROL_NOMBRE_DUPLICADO');
    });

    it('rechaza quitar usuarios:administrar al último rol activo que lo otorga con usuarios activos', async () => {
      const id = await rolDeLaSesion();
      const { body } = await editar(id, { nombre: 'Rol de prueba', descripcion: 'x', permisos: ['panel:leer'] }).expect(409);
      expect(body).toMatchObject({
        code: 'ROL_ULTIMO_ADMINISTRADOR',
        campos: { permisos: 'ROL_ULTIMO_ADMINISTRADOR' },
      });
    });

    it('permite quitar usuarios:administrar si otro rol activo lo otorga a un usuario activo', async () => {
      const otro = await crearRol('Gerencia', ['usuarios:administrar']);
      await agregarUsuario(otro.id, 'gerente');
      const id = await rolDeLaSesion();
      await editar(id, { nombre: 'Rol de prueba', descripcion: 'x', permisos: ['panel:leer'] }).expect(200);
    });

    it('no cuenta como administrador a otro rol que otorga el permiso sin usuarios activos', async () => {
      const otro = await crearRol('Gerencia', ['usuarios:administrar']);
      await agregarUsuario(otro.id, 'gerente', false);
      const id = await rolDeLaSesion();
      await editar(id, { nombre: 'Rol de prueba', descripcion: 'x', permisos: ['panel:leer'] }).expect(409);
    });

    it('permite quitar usuarios:administrar a un rol sin usuarios activos', async () => {
      const otro = await crearRol('Gerencia', ['usuarios:administrar']);
      await editar(otro.id, { nombre: 'Gerencia', descripcion: 'x', permisos: ['panel:leer'] }).expect(200);
    });

    it('responde 404 NO_ENCONTRADO si el rol no existe', async () => {
      await editar(9999, { nombre: 'X', descripcion: 'x', permisos: ['panel:leer'] }).expect(404);
    });
  });

  describe('DELETE /api/roles/:id', () => {
    it('aplica baja física a un rol sin usuarios', async () => {
      const rol = await crearRol('Temporal');
      await eliminar(rol.id).expect(200, { datos: { baja: 'fisica' } });
      await request(contexto.app).get(`${RUTA}/${rol.id}`).set('Cookie', cookie).expect(404);
    });

    it('aplica baja lógica a un rol cuyos usuarios están todos inactivos', async () => {
      const rol = await crearRol('Temporada');
      await agregarUsuario(rol.id, 'temporario', false);
      await eliminar(rol.id).expect(200, { datos: { baja: 'logica' } });
      const { body } = await request(contexto.app).get(`${RUTA}/${rol.id}`).set('Cookie', cookie).expect(200);
      expect(body.datos.activo).toBe(false);
    });

    it('rechaza eliminar un rol con usuarios activos', async () => {
      const rol = await crearRol('Ventas');
      await agregarUsuario(rol.id, 'vendedor');
      const { body } = await eliminar(rol.id).expect(409);
      expect(body).toEqual({
        status: 409,
        code: 'ROL_CON_USUARIOS_ACTIVOS',
        mensaje: 'El rol tiene usuarios activos y no puede desactivarse. Primero deben asignarse esos usuarios a otro rol.',
      });
    });

    it('rechaza eliminar el rol de la sesión, que tiene un usuario activo', async () => {
      await eliminar(await rolDeLaSesion()).expect(409);
    });
  });

  describe('POST /api/roles/:id/reactivar', () => {
    it('vuelve a activar un rol dado de baja lógica', async () => {
      const rol = await crearRol('Temporada');
      await agregarUsuario(rol.id, 'temporario', false);
      await eliminar(rol.id).expect(200);
      const { body } = await request(contexto.app).post(`${RUTA}/${rol.id}/reactivar`).set('Cookie', cookie).expect(200);
      expect(body.datos).toMatchObject({ id: rol.id, activo: true, usuariosActivos: 0 });
    });

    it('responde 404 NO_ENCONTRADO si el rol no existe', async () => {
      await request(contexto.app).post(`${RUTA}/9999/reactivar`).set('Cookie', cookie).expect(404);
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
      const { body } = await request(contexto.app).post(RUTA).set('Cookie', otra).send({}).expect(403);
      expect(body.code).toBe('SIN_PERMISO');
    });
  });
});
