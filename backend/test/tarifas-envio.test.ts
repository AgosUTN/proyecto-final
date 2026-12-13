import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ConfiguracionEnvio } from '../src/modules/tarifas-envio/configuracion-envio.entity';
import { TarifaEnvio } from '../src/modules/tarifas-envio/tarifa-envio.entity';
import { proponerEnvio, tarifasEnvioService } from '../src/modules/tarifas-envio/tarifas-envio.service';
import { Provincia } from '../src/shared/direccion';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';
import type { Permiso } from '../src/shared/auth/permisos';

describe('Tarifas de envío', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  const asegurar = () => contexto.enContexto(() => tarifasEnvioService.asegurarCatalogo());
  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', cookie);
  const otraSesion = async (nombreUsuario: string, permisos: Permiso[]) => {
    await crearUsuario(contexto.orm, { nombreUsuario, permisos });
    return iniciarSesion(contexto.app, nombreUsuario);
  };
  const tarifaDe = (provincia: Provincia) => contexto.orm.em.fork().findOneOrFail(TarifaEnvio, { provincia });

  beforeEach(async () => {
    await asegurar();
    cookie = await sesionCon(contexto.orm, contexto.app, ['parametros:editar']);
  });

  describe('Catálogo de filas fijas', () => {
    it('crea al arrancar una tarifa por provincia, sin importe y con 5 días, y la configuración vacía', async () => {
      const em = contexto.orm.em.fork();
      expect(await em.count(TarifaEnvio, {})).toBe(24);
      expect(await em.count(TarifaEnvio, { importe: null, diasEntrega: 5 })).toBe(24);
      expect(await em.count(ConfiguracionEnvio, {})).toBe(1);
      expect(await asegurar()).toEqual({ tarifas: 0, configuracion: false });
    });

    it('completa solo las filas que faltan y conserva las editadas', async () => {
      const em = contexto.orm.em.fork();
      const cordoba = await em.findOneOrFail(TarifaEnvio, { provincia: Provincia.CORDOBA });
      cordoba.importe = 450000;
      em.remove(await em.findOneOrFail(TarifaEnvio, { provincia: Provincia.SALTA }));
      await em.flush();
      expect(await asegurar()).toEqual({ tarifas: 1, configuracion: false });
      expect((await tarifaDe(Provincia.CORDOBA)).importe).toBe(450000);
    });
  });

  describe('GET y PUT /api/tarifas-de-envio', () => {
    it('lista las 24 provincias en una página', async () => {
      const { body } = await con(request(contexto.app).get('/api/tarifas-de-envio')).expect(200);
      expect(body.total).toBe(24);
      expect(body.datos).toHaveLength(24);
      expect(body.datos[0]).toEqual({ id: expect.any(Number), provincia: expect.any(String), importe: null, diasEntrega: 5 });
    });

    it('edita el importe y los días de entrega de una provincia', async () => {
      const { id } = await tarifaDe(Provincia.MENDOZA);
      const { body } = await con(request(contexto.app).put(`/api/tarifas-de-envio/${id}`))
        .send({ importe: 8500.5, diasEntrega: 7 })
        .expect(200);
      expect(body.datos).toMatchObject({ provincia: 'MENDOZA', importe: 8500.5, diasEntrega: 7 });
      await con(request(contexto.app).put(`/api/tarifas-de-envio/${id}`)).send({ importe: null, diasEntrega: 7 }).expect(200);
      expect((await tarifaDe(Provincia.MENDOZA)).importe).toBeNull();
    });

    it('valida el importe y los días: de 0 a 60, sin cambiar la provincia', async () => {
      const { id } = await tarifaDe(Provincia.JUJUY);
      const enviar = (cuerpo: object) => con(request(contexto.app).put(`/api/tarifas-de-envio/${id}`)).send(cuerpo);
      expect((await enviar({ importe: 10, diasEntrega: 61 }).expect(400)).body.campos).toEqual({
        diasEntrega: 'FUERA_DE_RANGO',
      });
      expect((await enviar({ importe: 1.234, diasEntrega: 3 }).expect(400)).body.campos).toEqual({
        importe: 'FORMATO_INVALIDO',
      });
      expect((await enviar({ provincia: 'SALTA', importe: 1, diasEntrega: 3 }).expect(400)).body.campos).toEqual({
        provincia: 'CAMPO_NO_PERMITIDO',
      });
    });

    it('responde 403 SIN_PERMISO sin parametros:editar', async () => {
      const otra = await otraSesion('vendedor', ['ventas:registrar']);
      await request(contexto.app).get('/api/tarifas-de-envio').set('Cookie', otra).expect(403);
    });

    it('no expone rutas para crear ni eliminar tarifas', async () => {
      await con(request(contexto.app).post('/api/tarifas-de-envio')).send({}).expect(404);
      await con(request(contexto.app).delete('/api/tarifas-de-envio/1')).expect(404);
    });
  });

  describe('Configuración de los envíos', () => {
    it('edita el monto mínimo para el envío gratuito y lo vacía', async () => {
      await con(request(contexto.app).put('/api/tarifas-de-envio/configuracion'))
        .send({ montoMinimoEnvioGratis: 150000 })
        .expect(200);
      const { body } = await con(request(contexto.app).get('/api/tarifas-de-envio/configuracion')).expect(200);
      expect(body.datos.montoMinimoEnvioGratis).toBe(150000);
      await con(request(contexto.app).put('/api/tarifas-de-envio/configuracion'))
        .send({ montoMinimoEnvioGratis: null })
        .expect(200);
      expect(await contexto.orm.em.fork().count(ConfiguracionEnvio, {})).toBe(1);
    });
  });

  describe('GET /api/tarifas-de-envio/propuesta', () => {
    const proponer = (sesion: string[], provincia: string, totalSinEnvio: number) =>
      request(contexto.app)
        .get('/api/tarifas-de-envio/propuesta')
        .query({ provincia, totalSinEnvio })
        .set('Cookie', sesion);

    beforeEach(async () => {
      const em = contexto.orm.em.fork();
      const tarifa = await em.findOneOrFail(TarifaEnvio, { provincia: Provincia.SANTA_FE });
      tarifa.importe = 600000;
      tarifa.diasEntrega = 3;
      (await em.findOneOrFail(ConfiguracionEnvio, { id: { $gt: 0 } })).montoMinimoEnvioGratis = 10000000;
      await em.flush();
    });

    it('propone el importe de la tarifa de la provincia y la entrega estimada', async () => {
      const vendedor = await otraSesion('vendedor', ['ventas:registrar']);
      const { body } = await proponer(vendedor, 'SANTA_FE', 25000).expect(200);
      expect(body.datos).toEqual({
        provincia: 'SANTA_FE',
        importe: 6000,
        envioGratis: false,
        diasEntrega: 3,
        fechaEntregaEstimada: sumarDias(diaEnArgentina(), 3),
      });
    });

    it('RNS-VENTA-15: propone el envío sin costo cuando el total alcanza el mínimo', async () => {
      const mayorista = await otraSesion('mayorista', ['mayoristas:administrar']);
      const { body } = await proponer(mayorista, 'SANTA_FE', 100000).expect(200);
      expect(body.datos).toMatchObject({ importe: 0, envioGratis: true });
    });

    it('sin importe en la tarifa, no propone un importe', async () => {
      const vendedor = await otraSesion('vendedor', ['ventas:registrar']);
      const { body } = await proponer(vendedor, 'CHUBUT', 100).expect(200);
      expect(body.datos).toMatchObject({ importe: null, envioGratis: false, diasEntrega: 5 });
    });

    it('valida la provincia y el total', async () => {
      const vendedor = await otraSesion('vendedor', ['ventas:registrar']);
      const { body } = await proponer(vendedor, 'ATLANTIDA', -1).expect(400);
      expect(body.campos).toEqual({ provincia: 'VALOR_NO_PERMITIDO', totalSinEnvio: 'FUERA_DE_RANGO' });
    });

    it('responde 403 SIN_PERMISO sin ventas:registrar ni mayoristas:administrar', async () => {
      await proponer(cookie, 'SANTA_FE', 100).expect(403);
    });
  });

  describe('proponerEnvio', () => {
    it('sin mínimo configurado no hay envío gratuito', () => {
      expect(proponerEnvio({ importe: 500 }, null, 1_000_000)).toEqual({ importe: 500, envioGratis: false });
      expect(proponerEnvio({ importe: 500 }, 1000, 1000)).toEqual({ importe: 0, envioGratis: true });
      expect(proponerEnvio({ importe: null }, 1000, 999)).toEqual({ importe: null, envioGratis: false });
    });
  });
});
