import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { Usuario } from '../src/modules/usuarios/usuario.entity';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const RUTA = '/api/auditoria';

interface Fila {
  entidad: string;
  idEntidad: number;
  accion: string;
  motivoSistema: string;
  usuario: string;
  usuarioId: number;
}

describe('Auditoría', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['auditoria:leer', 'parametros:editar', 'usuarios:administrar']);
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', cookie);
  const listar = (query: Record<string, string | number> = {}) =>
    con(request(contexto.app).get(RUTA)).query({ tamanio: 100, ...query });
  const motivos = async (query: Record<string, string | number> = {}) => {
    const { body } = await listar(query).expect(200);
    return (body.datos as Fila[]).map((fila) => fila.motivoSistema).sort();
  };
  const crearCategoria = async (nombre: string) => {
    const { body } = await con(request(contexto.app).post('/api/categorias'))
      .send({ nombre, descripcion: `Descripción de ${nombre}`, padreId: null })
      .expect(201);
    return body.datos.id as number;
  };
  const idSesion = async () => (await contexto.orm.em.fork().findOneOrFail(Usuario, { nombreUsuario: 'prueba' })).id;

  describe('Registro de cambios', () => {
    it('RNS-AUD-01/04: registra el alta con un registro por campo, el usuario de la sesión y la entidad', async () => {
      const id = await crearCategoria('Vajilla');
      const { body } = await listar({ entidad: 'CATEGORIA' }).expect(200);
      expect(body.total).toBe(4);
      expect(body.datos[0]).toEqual({
        id: expect.any(Number),
        fechaHora: expect.any(String),
        usuarioId: await idSesion(),
        usuario: 'prueba',
        entidad: 'CATEGORIA',
        idEntidad: id,
        accion: 'ALTA',
        motivoSistema: expect.any(String),
      });
      expect(await motivos({ entidad: 'CATEGORIA' })).toEqual([
        'ALTA_activo_FROM_NULL_TO_true',
        'ALTA_descripcion_FROM_NULL_TO_Descripción de Vajilla',
        'ALTA_nombre_FROM_NULL_TO_Vajilla',
        'ALTA_padre_id_FROM_NULL_TO_NULL',
      ]);
    });

    it('RNS-AUD-03/04: registra solo los campos modificados, con su valor anterior y su valor nuevo', async () => {
      const id = await crearCategoria('Vajilla');
      await con(request(contexto.app).put(`/api/categorias/${id}`))
        .send({ nombre: 'Cristalería', descripcion: 'Descripción de Vajilla', padreId: null })
        .expect(200);
      expect(await motivos({ accion: 'MODIFICACION' })).toEqual(['MODIFICACION_nombre_FROM_Vajilla_TO_Cristalería']);
    });

    it('RNS-AUD-04: registra la baja física con los valores que tenía el registro', async () => {
      const id = await crearCategoria('Vajilla');
      await con(request(contexto.app).delete(`/api/categorias/${id}`)).expect(200);
      const { body } = await listar({ accion: 'BAJA_FISICA' }).expect(200);
      expect(body.total).toBe(4);
      expect((body.datos as Fila[]).every((fila) => fila.idEntidad === id)).toBe(true);
      expect(body.datos.map((fila: Fila) => fila.motivoSistema)).toContain('BAJA_FISICA_nombre_FROM_Vajilla_TO_NULL');
    });

    it('RNS-AUD-02: audita roles y usuarios, y registra la baja lógica de un usuario', async () => {
      const em = contexto.orm.em.fork();
      const empleado = await crearUsuario(contexto.orm, { nombreUsuario: 'empleado', permisos: ['stock:leer'] });
      await iniciarSesion(contexto.app, 'empleado');
      const rolId = (await em.findOneOrFail(Usuario, empleado.id, { populate: ['rol'] })).rol.id;

      await con(request(contexto.app).put(`/api/roles/${rolId}`))
        .send({ nombre: 'Depósito', descripcion: 'Rol creado para los tests.', permisos: ['stock:leer', 'stock:ajustar'] })
        .expect(200);
      await con(request(contexto.app).delete(`/api/usuarios/${empleado.id}`)).expect(200);

      expect(await motivos({ entidad: 'ROL' })).toEqual([
        'MODIFICACION_nombre_FROM_Rol de empleado_TO_Depósito',
        'MODIFICACION_permisos_FROM_["stock:leer"]_TO_["stock:leer","stock:ajustar"]',
      ]);
      expect(await motivos({ entidad: 'USUARIO' })).toEqual(['BAJA_LOGICA_activo_FROM_true_TO_false']);
    });

    it('nunca registra los valores de la contraseña', async () => {
      const empleado = await crearUsuario(contexto.orm, { nombreUsuario: 'empleado' });
      await con(request(contexto.app).post(`/api/usuarios/${empleado.id}/restablecer-contrasena`))
        .send({ contrasena: 'Nueva.Clave.2026' })
        .expect(200);
      expect(await motivos({ entidad: 'USUARIO' })).toEqual(['MODIFICACION_hash_contrasena']);
    });

    it('no registra los cambios hechos sin sesión ni el último acceso del inicio de sesión', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'empleado' });
      await iniciarSesion(contexto.app, 'empleado');
      expect(await contexto.orm.em.fork().count(ObjetoAuditoria, {})).toBe(0);
    });
  });

  describe('GET /api/auditoria', () => {
    it('filtra por entidad, registro, usuario y rango de fechas', async () => {
      const vajilla = await crearCategoria('Vajilla');
      await crearCategoria('Textil');
      expect((await listar({ idEntidad: vajilla, entidad: 'CATEGORIA' })).body.total).toBe(4);
      expect((await listar({ usuarioId: await idSesion() })).body.total).toBe(8);
      expect((await listar({ usuarioId: 99999 })).body.total).toBe(0);

      const hora = 60 * 60 * 1000;
      const desde = new Date(Date.now() - hora).toISOString();
      const hasta = new Date(Date.now() + hora).toISOString();
      expect((await listar({ desde, hasta })).body.total).toBe(8);
      expect((await listar({ hasta: desde })).body.total).toBe(0);
    });

    it('busca en el motivo y ordena por fecha', async () => {
      await crearCategoria('Vajilla');
      await crearCategoria('Textil');
      const { body } = await listar({ q: 'Textil', orden: 'fechaHora', direccion: 'desc' }).expect(200);
      expect(body.total).toBe(2);
    });

    it('valida el rango de fechas y la entidad', async () => {
      const { body } = await listar({
        desde: '2026-11-30T03:00:00.000Z',
        hasta: '2026-11-29T03:00:00.000Z',
      }).expect(400);
      expect(body.campos).toEqual({ hasta: 'FORMATO_INVALIDO' });
      expect((await listar({ entidad: 'COMPROBANTE' }).expect(400)).body.campos).toEqual({ entidad: 'VALOR_NO_PERMITIDO' });
    });

    it('responde 403 SIN_PERMISO sin auditoria:leer', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:registrar'] });
      const otra = await iniciarSesion(contexto.app, 'vendedor');
      const { body } = await request(contexto.app).get(RUTA).set('Cookie', otra).expect(403);
      expect(body.code).toBe('SIN_PERMISO');
    });

    it('RNS-AUD-03: no expone rutas para crear, editar ni eliminar registros', async () => {
      await con(request(contexto.app).post(RUTA)).send({}).expect(404);
      await con(request(contexto.app).put(`${RUTA}/1`)).send({}).expect(404);
      await con(request(contexto.app).delete(`${RUTA}/1`)).expect(404);
    });
  });
});
