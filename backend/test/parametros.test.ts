import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { CanalVenta } from '../src/modules/canales-venta/canal-venta.entity';
import { canalesVentaService } from '../src/modules/canales-venta/canales-venta.service';
import { MedioPago } from '../src/modules/medios-pago/medio-pago.entity';
import { mediosPagoService } from '../src/modules/medios-pago/medios-pago.service';
import { PoliticaDevolucion } from '../src/modules/politica-devolucion/politica-devolucion.entity';
import { politicaDevolucionService } from '../src/modules/politica-devolucion/politica-devolucion.service';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

describe('Parámetros', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  const asegurarCatalogos = () =>
    contexto.enContexto(async () => ({
      canales: await canalesVentaService.asegurarCatalogo(),
      medios: await mediosPagoService.asegurarCatalogo(),
      politica: await politicaDevolucionService.asegurarRegistro(),
    }));

  beforeEach(async () => {
    await asegurarCatalogos();
    cookie = await sesionCon(contexto.orm, contexto.app, ['parametros:editar']);
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', cookie);
  const idDe = async (entidad: typeof CanalVenta | typeof MedioPago, nombre: string) =>
    (await contexto.orm.em.fork().findOneOrFail(entidad as typeof CanalVenta, { nombre } as never)).id;

  describe('Catálogos de filas fijas', () => {
    it('crea al arrancar los canales, los medios de pago y la política, una sola vez', async () => {
      expect(await contexto.orm.em.fork().count(CanalVenta, {})).toBe(5);
      expect(await contexto.orm.em.fork().count(MedioPago, {})).toBe(4);
      expect(await contexto.orm.em.fork().count(PoliticaDevolucion, {})).toBe(1);
      expect(await asegurarCatalogos()).toEqual({ canales: 0, medios: 0, politica: false });
    });

    it('completa solo las filas que faltan y conserva las editadas', async () => {
      const em = contexto.orm.em.fork();
      const debito = await em.findOneOrFail(MedioPago, { nombre: 'DEBITO' as never });
      debito.comisionPorcentaje = 3.5;
      em.remove(await em.findOneOrFail(MedioPago, { nombre: 'EFECTIVO' as never }));
      await em.flush();
      expect((await asegurarCatalogos()).medios).toBe(1);
      const recargado = await contexto.orm.em.fork().findOneOrFail(MedioPago, { nombre: 'DEBITO' as never });
      expect(recargado.comisionPorcentaje).toBe(3.5);
    });
  });

  describe('GET /api/canales-de-venta', () => {
    it('lista los cinco canales del modelo de dominio', async () => {
      const { body } = await con(request(contexto.app).get('/api/canales-de-venta')).query({ orden: 'id' }).expect(200);
      expect(body.total).toBe(5);
      expect(body.datos.map((c: { nombre: string }) => c.nombre)).toEqual([
        'MOSTRADOR',
        'MERCADO_LIBRE',
        'ECOMMERCE_PROPIO',
        'REDES_SOCIALES',
        'VENTA_MANUAL_MAYORISTA',
      ]);
      expect(body.datos[1]).toEqual({
        id: expect.any(Number),
        nombre: 'MERCADO_LIBRE',
        comisionPorcentaje: 15,
        esAutomatizado: true,
        requiereEnvio: true,
      });
    });

    it('responde 403 SIN_PERMISO sin parametros:editar ni ventas:registrar', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'deposito', permisos: ['stock:leer'] });
      const otra = await iniciarSesion(contexto.app, 'deposito');
      const { body } = await request(contexto.app).get('/api/canales-de-venta').set('Cookie', otra).expect(403);
      expect(body.code).toBe('SIN_PERMISO');
    });
  });

  describe('PUT /api/canales-de-venta/:id', () => {
    it('RNS-CAN-03: edita la comisión informativa y los indicadores del canal', async () => {
      const id = await idDe(CanalVenta, 'REDES_SOCIALES');
      const { body } = await con(request(contexto.app).put(`/api/canales-de-venta/${id}`))
        .send({ comisionPorcentaje: 4.25, esAutomatizado: false, requiereEnvio: true })
        .expect(200);
      expect(body.datos).toMatchObject({ nombre: 'REDES_SOCIALES', comisionPorcentaje: 4.25, requiereEnvio: true });
      const { body: leido } = await con(request(contexto.app).get(`/api/canales-de-venta/${id}`)).expect(200);
      expect(leido.datos.comisionPorcentaje).toBe(4.25);
    });

    it('no permite cambiar el nombre del canal', async () => {
      const id = await idDe(CanalVenta, 'MOSTRADOR');
      const { body } = await con(request(contexto.app).put(`/api/canales-de-venta/${id}`))
        .send({ nombre: 'OTRO', comisionPorcentaje: 0, esAutomatizado: false, requiereEnvio: false })
        .expect(400);
      expect(body.campos).toEqual({ nombre: 'CAMPO_NO_PERMITIDO' });
    });

    it('valida la comisión: de 0 a 100 con hasta dos decimales', async () => {
      const id = await idDe(CanalVenta, 'MOSTRADOR');
      const enviar = (comisionPorcentaje: number) =>
        con(request(contexto.app).put(`/api/canales-de-venta/${id}`)).send({
          comisionPorcentaje,
          esAutomatizado: false,
          requiereEnvio: false,
        });
      expect((await enviar(100.01).expect(400)).body.campos).toEqual({ comisionPorcentaje: 'FUERA_DE_RANGO' });
      expect((await enviar(-1).expect(400)).body.campos).toEqual({ comisionPorcentaje: 'FUERA_DE_RANGO' });
      expect((await enviar(1.234).expect(400)).body.campos).toEqual({ comisionPorcentaje: 'FORMATO_INVALIDO' });
      await enviar(0.1).expect(200);
    });

    it('responde 404 NO_ENCONTRADO si el canal no existe', async () => {
      await con(request(contexto.app).put('/api/canales-de-venta/9999'))
        .send({ comisionPorcentaje: 0, esAutomatizado: false, requiereEnvio: false })
        .expect(404);
    });

    it('no expone rutas para crear ni eliminar canales', async () => {
      await con(request(contexto.app).post('/api/canales-de-venta')).send({}).expect(404);
      await con(request(contexto.app).delete('/api/canales-de-venta/1')).expect(404);
    });
  });

  describe('Medios de pago', () => {
    it('RNS-MPG-01: lista efectivo, débito, crédito y transferencia', async () => {
      const { body } = await con(request(contexto.app).get('/api/medios-de-pago')).query({ orden: 'id' }).expect(200);
      expect(body.datos.map((m: { nombre: string }) => m.nombre)).toEqual([
        'EFECTIVO',
        'DEBITO',
        'CREDITO',
        'TRANSFERENCIA',
      ]);
    });

    it('RNS-MPG-02: edita la comisión informativa y el indicador de procesamiento', async () => {
      const id = await idDe(MedioPago, 'CREDITO');
      const { body } = await con(request(contexto.app).put(`/api/medios-de-pago/${id}`))
        .send({ requiereProcesamiento: false, comisionPorcentaje: 6.5 })
        .expect(200);
      expect(body.datos).toMatchObject({ nombre: 'CREDITO', requiereProcesamiento: false, comisionPorcentaje: 6.5 });
    });

    it('valida el body', async () => {
      const id = await idDe(MedioPago, 'EFECTIVO');
      const { body } = await con(request(contexto.app).put(`/api/medios-de-pago/${id}`)).send({}).expect(400);
      expect(body.campos).toEqual({ requiereProcesamiento: 'REQUERIDO', comisionPorcentaje: 'REQUERIDO' });
    });
  });

  describe('Política de devolución', () => {
    it('devuelve el registro único con los días iniciales', async () => {
      const { body } = await con(request(contexto.app).get('/api/politica-de-devolucion')).expect(200);
      expect(body.datos).toEqual({
        diasHastaSinMotivo: 10,
        diasHastaSinMotivoDistancia: 10,
        fechaUltimaModificacion: expect.any(String),
      });
    });

    it('edita los días para devolver sin motivo', async () => {
      await con(request(contexto.app).put('/api/politica-de-devolucion'))
        .send({ diasHastaSinMotivo: 30, diasHastaSinMotivoDistancia: 15 })
        .expect(200);
      const { body } = await con(request(contexto.app).get('/api/politica-de-devolucion')).expect(200);
      expect(body.datos).toMatchObject({ diasHastaSinMotivo: 30, diasHastaSinMotivoDistancia: 15 });
      expect(await contexto.orm.em.fork().count(PoliticaDevolucion, {})).toBe(1);
    });

    it('valida los días: entero de 0 a 365', async () => {
      const enviar = (diasHastaSinMotivo: number) =>
        con(request(contexto.app).put('/api/politica-de-devolucion')).send({
          diasHastaSinMotivo,
          diasHastaSinMotivoDistancia: 10,
        });
      expect((await enviar(366).expect(400)).body.campos).toEqual({ diasHastaSinMotivo: 'FUERA_DE_RANGO' });
      expect((await enviar(2.5).expect(400)).body.campos).toEqual({ diasHastaSinMotivo: 'FORMATO_INVALIDO' });
      await enviar(0).expect(200);
    });

    it('Ley 24.240, art. 34: las ventas a distancia admiten al menos 10 días', async () => {
      const { body } = await con(request(contexto.app).put('/api/politica-de-devolucion'))
        .send({ diasHastaSinMotivo: 0, diasHastaSinMotivoDistancia: 9 })
        .expect(400);
      expect(body.campos).toEqual({ diasHastaSinMotivoDistancia: 'FUERA_DE_RANGO' });
    });
  });
});
