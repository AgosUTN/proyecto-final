import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { CondicionPago } from '../src/modules/condiciones-pago/condicion-pago.entity';
import { condicionesPagoService } from '../src/modules/condiciones-pago/condiciones-pago.service';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

describe('Condiciones de pago', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['compras:gestionar']);
  });

  const valida = { nombre: '3 cuotas a 30 días', cantidadCuotas: 3, diasPrimeraCuota: 30, diasEntreCuotas: 30 };
  const crear = (body: object) =>
    request(contexto.app).post('/api/condiciones-de-pago').set('Cookie', cookie).send(body);
  const editar = (id: number, body: object) =>
    request(contexto.app).put(`/api/condiciones-de-pago/${id}`).set('Cookie', cookie).send(body);
  const asegurarContado = () => contexto.enContexto(() => condicionesPagoService.asegurarContado());

  describe('Condición inicial', () => {
    it('crea «Contado» al arrancar, una sola vez', async () => {
      expect(await asegurarContado()).toBe(true);
      expect(await asegurarContado()).toBe(false);
      const condiciones = await contexto.orm.em.fork().find(CondicionPago, {});
      expect(condiciones).toHaveLength(1);
      expect(condiciones[0]).toMatchObject({
        nombre: 'Contado',
        cantidadCuotas: 1,
        diasPrimeraCuota: 0,
        diasEntreCuotas: 0,
        activo: true,
      });
    });

    it('conserva «Contado» editada y no la duplica', async () => {
      await asegurarContado();
      const em = contexto.orm.em.fork();
      const contado = await em.findOneOrFail(CondicionPago, { nombre: 'Contado' });
      contado.diasPrimeraCuota = 10;
      await em.flush();
      expect(await asegurarContado()).toBe(false);
      const recargada = await contexto.orm.em.fork().findOneOrFail(CondicionPago, { nombre: 'Contado' });
      expect(recargada.diasPrimeraCuota).toBe(10);
    });
  });

  describe('POST /api/condiciones-de-pago', () => {
    it('crea una condición válida', async () => {
      const { body } = await crear(valida).expect(201);
      expect(body.datos).toEqual({
        id: expect.any(Number),
        ...valida,
        activo: true,
        fechaUltimaModificacion: expect.any(String),
      });
    });

    it('acepta una sola cuota con 0 días entre cuotas', async () => {
      await crear({ nombre: 'A 15 días', cantidadCuotas: 1, diasPrimeraCuota: 15, diasEntreCuotas: 0 }).expect(201);
    });

    it('rechaza un nombre repetido, sin distinguir mayúsculas ni tildes', async () => {
      await crear(valida).expect(201);
      const { body } = await crear({ ...valida, nombre: '3 CUOTAS A 30 DIAS' }).expect(409);
      expect(body).toEqual({
        status: 409,
        code: 'CONDICION_PAGO_NOMBRE_DUPLICADO',
        mensaje: 'Ya existe una condición de pago con ese nombre.',
        campos: { nombre: 'CONDICION_PAGO_NOMBRE_DUPLICADO' },
      });
    });

    it('valida el nombre', async () => {
      const vacio = await crear({ ...valida, nombre: '  ' }).expect(400);
      expect(vacio.body.campos).toEqual({ nombre: 'DEMASIADO_CORTO' });
      const largo = await crear({ ...valida, nombre: 'x'.repeat(101) }).expect(400);
      expect(largo.body.campos).toEqual({ nombre: 'DEMASIADO_LARGO' });
      await crear({ ...valida, nombre: 'x'.repeat(100) }).expect(201);
    });

    it('acepta los límites de cuotas y días', async () => {
      await crear({ nombre: 'Mínimos', cantidadCuotas: 2, diasPrimeraCuota: 0, diasEntreCuotas: 1 }).expect(201);
      await crear({ nombre: 'Máximos', cantidadCuotas: 36, diasPrimeraCuota: 365, diasEntreCuotas: 365 }).expect(201);
    });

    it('rechaza cuotas y días fuera de rango', async () => {
      const casos: [object, string][] = [
        [{ cantidadCuotas: 0 }, 'cantidadCuotas'],
        [{ cantidadCuotas: 37 }, 'cantidadCuotas'],
        [{ diasPrimeraCuota: -1 }, 'diasPrimeraCuota'],
        [{ diasPrimeraCuota: 366 }, 'diasPrimeraCuota'],
        [{ diasEntreCuotas: 366 }, 'diasEntreCuotas'],
        [{ diasEntreCuotas: -1 }, 'diasEntreCuotas'],
      ];
      for (const [cambio, campo] of casos) {
        const { body } = await crear({ ...valida, ...cambio }).expect(400);
        expect(body.campos).toEqual({ [campo]: 'FUERA_DE_RANGO' });
      }
      const decimal = await crear({ ...valida, cantidadCuotas: 2.5 }).expect(400);
      expect(decimal.body.campos).toEqual({ cantidadCuotas: 'FORMATO_INVALIDO' });
    });

    it('rechaza una sola cuota con días entre cuotas distintos de 0', async () => {
      const { body } = await crear({ ...valida, cantidadCuotas: 1, diasEntreCuotas: 30 }).expect(400);
      expect(body.code).toBe('VALIDACION');
      expect(body.campos).toEqual({ diasEntreCuotas: 'FUERA_DE_RANGO' });
    });

    it('rechaza varias cuotas con 0 días entre cuotas', async () => {
      const { body } = await crear({ ...valida, cantidadCuotas: 3, diasEntreCuotas: 0 }).expect(400);
      expect(body.campos).toEqual({ diasEntreCuotas: 'FUERA_DE_RANGO' });
    });

    it('rechaza campos no declarados y faltantes', async () => {
      const extra = await crear({ ...valida, activo: false }).expect(400);
      expect(extra.body.campos).toEqual({ activo: 'CAMPO_NO_PERMITIDO' });
      const { diasEntreCuotas: _, ...sinDias } = valida;
      const faltante = await crear(sinDias).expect(400);
      expect(faltante.body.campos).toEqual({ diasEntreCuotas: 'REQUERIDO' });
    });

    it('audita el alta', async () => {
      const { body } = await crear(valida).expect(201);
      const registros = await contexto.orm.em
        .fork()
        .find(ObjetoAuditoria, { entidad: 'CONDICION_PAGO', idEntidad: body.datos.id });
      expect(registros.length).toBeGreaterThan(0);
    });
  });

  describe('PUT /api/condiciones-de-pago/:id', () => {
    it('edita todos los campos y desactiva la condición', async () => {
      const { body: creada } = await crear(valida).expect(201);
      const cambios = { nombre: '6 cuotas', cantidadCuotas: 6, diasPrimeraCuota: 0, diasEntreCuotas: 15, activo: false };
      const { body } = await editar(creada.datos.id, cambios).expect(200);
      expect(body.datos).toMatchObject({ id: creada.datos.id, ...cambios });
    });

    it('oculta la condición inactiva del listado salvo con incluirInactivos', async () => {
      const { body: creada } = await crear(valida).expect(201);
      await editar(creada.datos.id, { ...valida, activo: false }).expect(200);
      const listar = (query: object) =>
        request(contexto.app).get('/api/condiciones-de-pago').set('Cookie', cookie).query(query).expect(200);
      expect((await listar({})).body.total).toBe(0);
      const { body } = await listar({ incluirInactivos: true });
      expect(body.datos).toEqual([{ id: creada.datos.id, ...valida, activo: false }]);
    });

    it('conserva el nombre propio y rechaza el de otra condición', async () => {
      const { body: creada } = await crear(valida).expect(201);
      await crear({ ...valida, nombre: 'Contado' }).expect(201);
      await editar(creada.datos.id, { ...valida, nombre: '3 Cuotas a 30 Días', activo: true }).expect(200);
      const { body } = await editar(creada.datos.id, { ...valida, nombre: 'CONTADO', activo: true }).expect(409);
      expect(body.code).toBe('CONDICION_PAGO_NOMBRE_DUPLICADO');
    });

    it('aplica la regla cruzada y exige activo', async () => {
      const { body: creada } = await crear(valida).expect(201);
      const cruzada = await editar(creada.datos.id, { ...valida, cantidadCuotas: 1, activo: true }).expect(400);
      expect(cruzada.body.campos).toEqual({ diasEntreCuotas: 'FUERA_DE_RANGO' });
      const sinActivo = await editar(creada.datos.id, valida).expect(400);
      expect(sinActivo.body.campos).toEqual({ activo: 'REQUERIDO' });
    });

    it('responde 404 si la condición no existe', async () => {
      const { body } = await editar(999999, { ...valida, activo: true }).expect(404);
      expect(body.code).toBe('NO_ENCONTRADO');
    });
  });

  describe('GET /api/condiciones-de-pago/:id', () => {
    it('obtiene el detalle', async () => {
      const { body: creada } = await crear(valida).expect(201);
      const { body } = await request(contexto.app)
        .get(`/api/condiciones-de-pago/${creada.datos.id}`)
        .set('Cookie', cookie)
        .expect(200);
      const { fechaUltimaModificacion: _, ...datos } = creada.datos;
      expect(body.datos).toEqual({ ...datos, fechaUltimaModificacion: expect.any(String) });
    });
  });

  describe('Permisos', () => {
    it('responde 403 SIN_PERMISO sin compras:gestionar', async () => {
      await asegurarContado();
      const { id } = await contexto.orm.em.fork().findOneOrFail(CondicionPago, { nombre: 'Contado' });
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['proveedores:gestionar'] });
      const otra = await iniciarSesion(contexto.app, 'vendedor');
      const solicitudes = [
        request(contexto.app).get('/api/condiciones-de-pago'),
        request(contexto.app).get(`/api/condiciones-de-pago/${id}`),
        request(contexto.app).post('/api/condiciones-de-pago').send(valida),
        request(contexto.app).put(`/api/condiciones-de-pago/${id}`).send({ ...valida, activo: true }),
      ];
      for (const solicitud of solicitudes) {
        const { body } = await solicitud.set('Cookie', otra).expect(403);
        expect(body.code).toBe('SIN_PERMISO');
      }
    });
  });
});
