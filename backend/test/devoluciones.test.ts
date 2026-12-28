import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { CanalVenta, NombreCanalVenta } from '../src/modules/canales-venta/canal-venta.entity';
import { Comprobante, TipoComprobante } from '../src/modules/comprobantes/comprobante.entity';
import { Devolucion } from '../src/modules/devoluciones/devolucion.entity';
import { Pedido } from '../src/modules/pedidos/pedido.entity';
import { PoliticaDevolucion } from '../src/modules/politica-devolucion/politica-devolucion.entity';
import { politicaDevolucionService } from '../src/modules/politica-devolucion/politica-devolucion.service';
import { MovimientoStock, TipoMovimientoStock } from '../src/modules/stock/movimiento-stock.entity';
import { Cuota } from '../src/modules/ventas/cuota.entity';
import { EstadoVenta, Venta } from '../src/modules/ventas/venta.entity';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { cambiarCanal, ENTREGA, prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

const RUTA = '/api/devoluciones';

const DIRECCION = {
  calle: 'Av. Pellegrini',
  numero: '1250',
  piso: null,
  departamento: null,
  codigoPostal: 'S2000ABC',
  localidad: 'Rosario',
  provincia: 'SANTA_FE',
};

describe('Devoluciones', () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;

  beforeEach(async () => {
    e = await prepararEscenarioDeVentas(contexto);
    await contexto.enContexto(() => politicaDevolucionService.asegurarRegistro());
    await contexto.orm.em.fork().nativeUpdate(PoliticaDevolucion, { id: { $gt: 0 } }, { diasHastaSinMotivo: 10 });
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T, cookie = e.cookie) =>
    solicitud.set('Cookie', cookie);
  const api = () => request(contexto.app);
  const fork = () => contexto.orm.em.fork();

  /** Registra una venta de mostrador en efectivo (dos unidades a $4.500) y devuelve su id y el de su línea. */
  const venta = async (cambios: Record<string, unknown> = {}) => {
    const { body } = await e.registrar(cambios).expect(201);
    return { ventaId: body.datos.id as number, lineaId: body.datos.lineas[0].id as number };
  };
  const solicitar = (ventaId: number, lineas: object[], cookie = e.cookie) =>
    con(api().post(RUTA), cookie).send({ ventaId, lineas });
  const solicitada = async (cantidad = 1, motivo = 'DEFECTO_FABRICACION', cambios: Record<string, unknown> = {}) => {
    const ids = await venta(cambios);
    const { body } = await solicitar(ids.ventaId, [{ lineaVentaId: ids.lineaId, cantidad, motivo }]).expect(201);
    return { ...ids, id: body.datos[0].id as number };
  };
  const accion = (id: number, nombre: string, cuerpo: object = {}, cookie = e.cookie) =>
    con(api().post(`${RUTA}/${id}/${nombre}`), cookie).send(cuerpo);
  const aprobar = (id: number, cambios: object = {}) =>
    accion(id, 'evaluar', { devolucionAprobada: true, observaciones: null, ...cambios }).expect(200);
  const recibir = (id: number, cambios: object = {}) =>
    accion(id, 'recibir', { aptoReingreso: true, observaciones: null, ...cambios }).expect(200);
  const procesar = (id: number, cambios: object = {}) =>
    accion(id, 'procesar', { metodoDevolucion: 'DINERO_EFECTIVO', referencia: null, ...cambios });
  const recibida = async (cantidad = 1, motivo = 'DEFECTO_FABRICACION', cambios: Record<string, unknown> = {}) => {
    const ids = await solicitada(cantidad, motivo, cambios);
    await aprobar(ids.id);
    await recibir(ids.id);
    return ids;
  };
  /** Venta por redes sociales con $1.500 de envío, ya entregada. */
  const ventaConEnvio = async () => {
    await cambiarCanal(contexto, NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
    const ids = await venta({ canal: 'REDES_SOCIALES', totalEnvio: 1500, entrega: ENTREGA });
    await fork().nativeUpdate(Venta, { id: ids.ventaId }, { estado: EstadoVenta.ENTREGADA });
    return ids;
  };
  /** Deja la venta como entregada hace los días indicados. */
  const entregadaHace = (ventaId: number, dias: number) => {
    const fecha = new Date(Date.now() - dias * 24 * 60 * 60 * 1000);
    return fork().nativeUpdate(Venta, { id: ventaId }, { fechaVenta: fecha, fechaCompletada: fecha });
  };

  describe('POST /api/devoluciones', () => {
    it('CUU10.1 y RNS-DEV-05: registra una devolución por línea, pendiente de aprobación, con lo pagado por las unidades', async () => {
      const { ventaId, lineaId } = await venta();
      const { body } = await solicitar(ventaId, [
        { lineaVentaId: lineaId, cantidad: 1, motivo: 'CAMBIO_OPINION' },
      ]).expect(201);
      expect(body.datos).toEqual([
        expect.objectContaining({
          numero: expect.stringMatching(/^D-\d{5}$/),
          ventaId,
          venta: `V-${String(ventaId).padStart(5, '0')}`,
          cantidadDevuelta: 1,
          motivo: 'CAMBIO_OPINION',
          estado: 'PENDIENTE_APROBACION',
          importeReembolso: 4500,
          importeEnvioReembolsado: 0,
        }),
      ]);
      const { body: detalle } = await con(api().get(`${RUTA}/${body.datos[0].id}`)).expect(200);
      expect(detalle.datos).toMatchObject({
        canal: 'MOSTRADOR',
        cantidadVendida: 2,
        precioUnitarioReembolso: 4500,
        metodoDevolucion: 'DINERO_EFECTIVO',
        metodosDisponibles: ['DINERO_EFECTIVO', 'TRANSFERENCIA_BANCARIA'],
        evaluacion: null,
        notaCredito: null,
      });
    });

    it('RNS-DEV-05: el importe lleva el descuento de la línea y la devolución que la completa lleva el resto', async () => {
      // $4.500 × 3 con 10 %: $12.150; un tercio es $4.050
      const { ventaId, lineaId } = await venta({
        lineas: [{ varianteId: e.variantes[0], cantidad: 3, descuentoAplicado: 10 }],
      });
      const primera = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'OTRO' }]).expect(201);
      expect(primera.body.datos[0].importeReembolso).toBe(4050);
      const resto = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 2, motivo: 'OTRO' }]).expect(201);
      expect(resto.body.datos[0].importeReembolso).toBe(8100);
    });

    it('RNS-DEV-03: la cantidad no supera la vendida menos la ya solicitada; una rechazada no cuenta', async () => {
      const { ventaId, lineaId, id } = await solicitada(1);
      const excedida = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 2, motivo: 'OTRO' }]).expect(409);
      expect(excedida.body).toMatchObject({
        code: 'DEVOLUCION_CANTIDAD_EXCEDIDA',
        campos: { 'lineas.0.cantidad': 'DEVOLUCION_CANTIDAD_EXCEDIDA' },
      });

      await accion(id, 'evaluar', { devolucionAprobada: false, observaciones: 'Sin defecto visible.' }).expect(200);
      const { body } = await con(api().get(`${RUTA}/ventas/${ventaId}`)).expect(200);
      expect(body.datos.lineas[0]).toMatchObject({ cantidad: 2, solicitada: 0, devolvible: 2 });
      await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 2, motivo: 'OTRO' }]).expect(201);
    });

    it('rechaza la línea de otra venta', async () => {
      const primera = await venta();
      const segunda = await venta();
      const { body } = await solicitar(primera.ventaId, [
        { lineaVentaId: segunda.lineaId, cantidad: 1, motivo: 'OTRO' },
      ]).expect(409);
      expect(body.code).toBe('DEVOLUCION_LINEA_AJENA');
    });

    it('RNS-DEV-11: solo se devuelve una venta entregada', async () => {
      const { body: pendiente } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      const lineaId = pendiente.datos.lineas[0].id;
      const { body } = await solicitar(pendiente.datos.id, [
        { lineaVentaId: lineaId, cantidad: 1, motivo: 'OTRO' },
      ]).expect(409);
      expect(body.code).toBe('DEVOLUCION_VENTA_NO_ENTREGADA');
      await con(api().get(`${RUTA}/ventas/${pendiente.datos.id}`)).expect(409);
    });

    it('RNS-DEV-07: fuera del plazo de la política solo se admiten los motivos imputables al negocio', async () => {
      const { ventaId, lineaId } = await venta();
      await entregadaHace(ventaId, 11);
      const { body } = await solicitar(ventaId, [
        { lineaVentaId: lineaId, cantidad: 1, motivo: 'CAMBIO_OPINION' },
      ]).expect(409);
      expect(body).toMatchObject({
        code: 'DEVOLUCION_FUERA_DE_PLAZO',
        campos: { 'lineas.0.motivo': 'DEVOLUCION_FUERA_DE_PLAZO' },
      });
      await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'DEFECTO_FABRICACION' }]).expect(201);

      const { body: paraDevolver } = await con(api().get(`${RUTA}/ventas/${ventaId}`)).expect(200);
      expect(paraDevolver.datos).toMatchObject({ diasDesdeEntrega: 11, diasSinMotivo: 10 });
    });

    it('valida el cuerpo y exige el permiso de registrar devoluciones', async () => {
      const { ventaId, lineaId } = await venta();
      const { body } = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 0, motivo: 'ROTO' }]).expect(400);
      expect(body.campos).toEqual({ 'lineas.0.cantidad': 'FUERA_DE_RANGO', 'lineas.0.motivo': 'VALOR_NO_PERMITIDO' });

      await crearUsuario(contexto.orm, { nombreUsuario: 'deposito', permisos: ['devoluciones:verificar'] });
      const deposito = await iniciarSesion(contexto.app, 'deposito');
      await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'OTRO' }], deposito).expect(403);
      // Quien verifica la recepción consulta las devoluciones, pero no las ventas para solicitar una
      await con(api().get(RUTA), deposito).expect(200);
      await con(api().get(`${RUTA}/ventas`), deposito).expect(403);
    });
  });

  describe('GET /api/devoluciones', () => {
    it('busca por número de devolución, de venta o producto y filtra por estado y motivo', async () => {
      const primera = await solicitada(1, 'DEFECTO_FABRICACION');
      const segunda = await solicitada(1, 'CAMBIO_OPINION');
      await aprobar(segunda.id);

      const buscar = async (query: Record<string, string>) =>
        (await con(api().get(RUTA)).query(query).expect(200)).body.datos.map((d: { id: number }) => d.id);
      expect(await buscar({})).toEqual([segunda.id, primera.id]);
      expect(await buscar({ q: `D-${primera.id}` })).toEqual([primera.id]);
      expect(await buscar({ q: `V-${String(segunda.ventaId).padStart(5, '0')}` })).toEqual([segunda.id]);
      expect(await buscar({ q: 'copa' })).toHaveLength(2);
      expect(await buscar({ estado: 'APROBADA' })).toEqual([segunda.id]);
      expect(await buscar({ motivo: 'DEFECTO_FABRICACION' })).toEqual([primera.id]);
    });

    it('lista las ventas que admiten una devolución', async () => {
      const entregada = await venta();
      await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      const { body } = await con(api().get(`${RUTA}/ventas`)).expect(200);
      expect(body.datos).toEqual([
        expect.objectContaining({ id: entregada.ventaId, estado: 'ENTREGADA', totalNeto: 9000 }),
      ]);
    });
  });

  describe('POST /api/devoluciones/:id/evaluar', () => {
    it('RNS-EVAL-04: registra a quien evalúa; RNS-EVAL-03: el rechazo exige observaciones', async () => {
      const { id } = await solicitada();
      const sinObservaciones = await accion(id, 'evaluar', { devolucionAprobada: false, observaciones: null }).expect(
        400,
      );
      expect(sinObservaciones.body.campos).toEqual({ observaciones: 'REQUERIDO' });

      const { body } = await accion(id, 'evaluar', {
        devolucionAprobada: false,
        observaciones: 'La copa no presenta defectos.',
      }).expect(200);
      expect(body.datos).toMatchObject({
        estado: 'RECHAZADA',
        evaluacion: { devolucionAprobada: false, evaluador: 'prueba', observaciones: 'La copa no presenta defectos.' },
      });
      expect((await aprobar(id).catch((error) => error)).message).toMatch(/409/);
    });

    it('exige el permiso de evaluar', async () => {
      const { id } = await solicitada();
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['devoluciones:registrar'] });
      const vendedor = await iniciarSesion(contexto.app, 'vendedor');
      await accion(id, 'evaluar', { devolucionAprobada: true, observaciones: null }, vendedor).expect(403);
    });

    it('RNS-DEV-09: propone el envío solo si se devuelve toda la compra, y lo reembolsa una sola vez por venta', async () => {
      const ids = await ventaConEnvio();
      const { body } = await solicitar(ids.ventaId, [
        { lineaVentaId: ids.lineaId, cantidad: 1, motivo: 'DANADO_EN_ENVIO' },
      ]).expect(201);
      const primera = body.datos[0].id;
      const { body: detalle } = await con(api().get(`${RUTA}/${primera}`)).expect(200);
      expect(detalle.datos).toMatchObject({ reembolsaEnvioPropuesto: false, totalEnvioVenta: 1500 });
      // Quien evalúa puede reembolsarlo igual
      expect((await aprobar(primera, { reembolsaEnvio: true })).body.datos).toMatchObject({
        importeEnvioReembolsado: 1500,
        evaluacion: { reembolsaEnvio: true },
      });

      // La segunda completa la compra: se propone, pero el envío ya se reembolsó
      const { body: otra } = await solicitar(ids.ventaId, [
        { lineaVentaId: ids.lineaId, cantidad: 1, motivo: 'DEFECTO_FABRICACION' },
      ]).expect(201);
      const segunda = (await con(api().get(`${RUTA}/${otra.datos[0].id}`)).expect(200)).body.datos;
      expect(segunda.reembolsaEnvioPropuesto).toBe(true);
      expect((await aprobar(otra.datos[0].id)).body.datos.importeEnvioReembolsado).toBe(0);
    });

    it('RNS-DEV-09: en una venta a distancia, el arrepentimiento de toda la compra propone el envío', async () => {
      const ids = await ventaConEnvio();
      const { body } = await solicitar(ids.ventaId, [
        { lineaVentaId: ids.lineaId, cantidad: 2, motivo: 'CAMBIO_OPINION' },
      ]).expect(201);
      const id = body.datos[0].id;
      expect((await con(api().get(`${RUTA}/${id}`)).expect(200)).body.datos.reembolsaEnvioPropuesto).toBe(true);
      expect((await aprobar(id)).body.datos.importeEnvioReembolsado).toBe(1500);
    });

    it('RNS-DEV-09: la evaluación puede no reembolsar el envío de un motivo imputable', async () => {
      const ids = await ventaConEnvio();
      const { body } = await solicitar(ids.ventaId, [
        { lineaVentaId: ids.lineaId, cantidad: 2, motivo: 'DEFECTO_FABRICACION' },
      ]).expect(201);
      // Toda la compra por un motivo imputable: se propone, y quien evalúa lo cambia
      const evaluada = await aprobar(body.datos[0].id, { reembolsaEnvio: false });
      expect(evaluada.body.datos).toMatchObject({ importeEnvioReembolsado: 0, evaluacion: { reembolsaEnvio: false } });
    });
  });

  describe('POST /api/devoluciones/:id/recibir', () => {
    it('RNS-VMO-02: la mercadería apta vuelve al stock con un movimiento de devolución', async () => {
      const { id } = await solicitada();
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
      expect((await accion(id, 'recibir', { aptoReingreso: true, observaciones: null }).expect(409)).body.code).toBe(
        'DEVOLUCION_NO_RECIBIBLE',
      );
      await aprobar(id);
      const { body } = await recibir(id);
      expect(body.datos).toMatchObject({ estado: 'RECIBIDA', aptoReingreso: true });
      expect(await e.disponible(e.variantes[0]!)).toBe(9);
      const movimiento = await fork().findOneOrFail(MovimientoStock, { tipo: TipoMovimientoStock.DEVOLUCION });
      expect(movimiento).toMatchObject({ cantidad: 1, motivo: `Devolución D-${String(id).padStart(5, '0')}` });
    });

    it('la mercadería no apta entra y sale como pérdida, con las observaciones', async () => {
      const { id } = await solicitada();
      await aprobar(id);
      const sinMotivo = await accion(id, 'recibir', { aptoReingreso: false, observaciones: null }).expect(400);
      expect(sinMotivo.body.campos).toEqual({ observaciones: 'REQUERIDO' });
      await recibir(id, { aptoReingreso: false, observaciones: 'Copa astillada.' });
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
      const perdida = await fork().findOneOrFail(MovimientoStock, { tipo: TipoMovimientoStock.PERDIDA });
      expect(perdida).toMatchObject({ cantidad: -1, motivo: expect.stringContaining('Copa astillada.') });
    });

    it('RNS-DEV-08: el rechazo en la recepción no mueve el stock ni reintegra', async () => {
      const { id } = await solicitada();
      await aprobar(id);
      const { body } = await accion(id, 'rechazar-recepcion', { observaciones: 'La copa no es la vendida.' }).expect(
        200,
      );
      expect(body.datos).toMatchObject({
        estado: 'RECHAZADA_EN_RECEPCION',
        observacionesRecepcion: 'La copa no es la vendida.',
      });
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
      expect((await procesar(id).expect(409)).body.code).toBe('DEVOLUCION_NO_PROCESABLE');
    });
  });

  describe('POST /api/devoluciones/:id/procesar', () => {
    it('CUU10.3 y RNS-DEV-10: emite la nota de crédito parcial y deja la línea y la venta con devolución parcial', async () => {
      const { id, ventaId } = await recibida(1);
      const { body } = await procesar(id, {
        metodoDevolucion: 'TRANSFERENCIA_BANCARIA',
        referencia: 'TRF-0091',
      }).expect(200);
      expect(body.datos).toMatchObject({
        estado: 'PROCESADA',
        metodoDevolucion: 'TRANSFERENCIA_BANCARIA',
        referenciaReintegro: 'TRF-0091',
        importeImputadoCuotas: 0,
        notaCredito: { denominacion: expect.stringContaining('Nota de crédito') },
      });
      expect(body.datos.fechaProcesamiento).toEqual(expect.any(String));
      const nota = await fork().findOneOrFail(Comprobante, { venta: ventaId, tipo: TipoComprobante.NOTA_CREDITO });
      expect(nota.importeTotal).toBe(450000);
      const { body: detalleVenta } = await e.obtener(ventaId).expect(200);
      expect(detalleVenta.datos.estado).toBe('DEVOLUCION_PARCIAL');
      expect(detalleVenta.datos.lineas[0].estado).toBe('DEVOLUCION_PARCIAL');
    });

    it('RNS-VENTA-05: al devolver todas las unidades, la venta queda con devolución total', async () => {
      const { id, ventaId } = await recibida(2);
      await procesar(id).expect(200);
      const { body } = await e.obtener(ventaId).expect(200);
      expect(body.datos.estado).toBe('DEVOLUCION_TOTAL');
      expect(body.datos.lineas[0].estado).toBe('DEVOLUCION_TOTAL');
      // Ya no admite otra solicitud ni la cancelación
      expect((await con(api().get(`${RUTA}/ventas/${ventaId}`)).expect(409)).body.code).toBe(
        'DEVOLUCION_VENTA_NO_ENTREGADA',
      );
    });

    it('con el cobro del procesador, propone y realiza el reintegro por esa vía', async () => {
      const { body: pendiente } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      await con(api().post(`/api/ventas/${pendiente.datos.id}/confirmar-cobro`)).expect(200);
      const lineaId = pendiente.datos.lineas[0].id;
      const { body } = await solicitar(pendiente.datos.id, [
        { lineaVentaId: lineaId, cantidad: 1, motivo: 'DEFECTO_FABRICACION' },
      ]).expect(201);
      const id = body.datos[0].id;
      await aprobar(id);
      const { body: detalle } = await recibir(id);
      expect(detalle.datos).toMatchObject({
        metodoDevolucion: 'REINTEGRO_PROCESADOR',
        metodosDisponibles: ['REINTEGRO_PROCESADOR', 'DINERO_EFECTIVO', 'TRANSFERENCIA_BANCARIA'],
      });
      const { body: procesada } = await procesar(id, { metodoDevolucion: 'REINTEGRO_PROCESADOR' }).expect(200);
      expect(procesada.datos.referenciaReintegro).toMatch(/^SIM-R-/);
      expect(procesada.datos.reintegroPendiente).toBe(false);
    });

    it('sin cobro del procesador no se reintegra por esa vía', async () => {
      const { id } = await recibida();
      const { body } = await procesar(id, { metodoDevolucion: 'REINTEGRO_PROCESADOR' }).expect(409);
      expect(body).toMatchObject({
        code: 'DEVOLUCION_METODO_NO_DISPONIBLE',
        campos: { metodoDevolucion: 'DEVOLUCION_METODO_NO_DISPONIBLE' },
      });
    });

    it('un reintegro que el procesador rechaza deja la devolución procesada, con su nota y el reintegro pendiente', async () => {
      const { body: pendiente } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      await con(api().post(`/api/ventas/${pendiente.datos.id}/confirmar-cobro`)).expect(200);
      const { body } = await solicitar(pendiente.datos.id, [
        { lineaVentaId: pendiente.datos.lineas[0].id, cantidad: 1, motivo: 'DEFECTO_FABRICACION' },
      ]).expect(201);
      const id = body.datos[0].id;
      await aprobar(id);
      await recibir(id);
      // El simulador no reintegra un cobro que figura rechazado (importe terminado en ,99)
      const cobro = (await fork().findOneOrFail(Cuota, { venta: pendiente.datos.id })).referenciaPagoExterna;
      await fork().nativeUpdate(
        Cuota,
        { venta: pendiente.datos.id },
        { referenciaPagoExterna: 'SIM-99-00000000-0000-0000-0000-000000000000' },
      );
      const { body: procesada } = await procesar(id, { metodoDevolucion: 'REINTEGRO_PROCESADOR' }).expect(200);
      expect(procesada.datos).toMatchObject({ estado: 'PROCESADA', reintegroPendiente: true, importeReintegro: 4500 });
      expect(procesada.datos.notaCredito).not.toBeNull();
      expect(await fork().count(Comprobante, { tipo: TipoComprobante.NOTA_CREDITO })).toBe(1);

      // Reintentarlo vuelve a fallar; otro pedido al procesador, con el cobro aprobado, lo concreta
      const rechazo = await accion(id, 'reintegrar', { metodoDevolucion: 'REINTEGRO_PROCESADOR', referencia: null });
      expect(rechazo.status).toBe(409);
      expect(rechazo.body.code).toBe('DEVOLUCION_REINTEGRO_RECHAZADO');
      await fork().nativeUpdate(Cuota, { venta: pendiente.datos.id }, { referenciaPagoExterna: cobro });
      const { body: resuelta } = await accion(id, 'reintegrar', {
        metodoDevolucion: 'REINTEGRO_PROCESADOR',
        referencia: null,
      }).expect(200);
      expect(resuelta.datos).toMatchObject({ reintegroPendiente: false, referenciaReintegro: expect.stringMatching(/^SIM-R-/) });
      const otra = await accion(id, 'reintegrar', { metodoDevolucion: 'DINERO_EFECTIVO', referencia: null });
      expect(otra.body.code).toBe('DEVOLUCION_SIN_REINTEGRO_PENDIENTE');
    });

    it('el reintegro pendiente se registra por otro método, con su referencia', async () => {
      const { body: pendiente } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      await con(api().post(`/api/ventas/${pendiente.datos.id}/confirmar-cobro`)).expect(200);
      const { body } = await solicitar(pendiente.datos.id, [
        { lineaVentaId: pendiente.datos.lineas[0].id, cantidad: 1, motivo: 'DEFECTO_FABRICACION' },
      ]).expect(201);
      const id = body.datos[0].id;
      await aprobar(id);
      await recibir(id);
      await fork().nativeUpdate(
        Cuota,
        { venta: pendiente.datos.id },
        { referenciaPagoExterna: 'SIM-99-00000000-0000-0000-0000-000000000000' },
      );
      await procesar(id, { metodoDevolucion: 'REINTEGRO_PROCESADOR' }).expect(200);
      const { body: resuelta } = await accion(id, 'reintegrar', {
        metodoDevolucion: 'TRANSFERENCIA_BANCARIA',
        referencia: 'TRF-2201',
      }).expect(200);
      expect(resuelta.datos).toMatchObject({
        reintegroPendiente: false,
        metodoDevolucion: 'TRANSFERENCIA_BANCARIA',
        referenciaReintegro: 'TRF-2201',
      });
    });

    it('la compra de la tienda online solo se reintegra en la tienda, que el sistema registra', async () => {
      await cambiarCanal(contexto, NombreCanalVenta.ECOMMERCE_PROPIO, { activo: true });
      const { ventaId, lineaId } = await venta();
      await fork().nativeUpdate(Venta, { id: ventaId }, {
        canal: (await fork().findOneOrFail(CanalVenta, { nombre: NombreCanalVenta.ECOMMERCE_PROPIO })).id as never,
      });
      const { body: datos } = await con(api().get(`${RUTA}/ventas/${ventaId}`)).expect(200);
      expect(datos.datos.metodoInicial).toBe('TIENDA_ONLINE');
      const { body } = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'DEFECTO_FABRICACION' }]);
      const id = body.datos[0].id;
      await aprobar(id);
      const { body: recibidaBody } = await recibir(id);
      expect(recibidaBody.datos.metodosDisponibles).toEqual(['TIENDA_ONLINE']);
      expect((await procesar(id).expect(409)).body.code).toBe('DEVOLUCION_METODO_NO_DISPONIBLE');
      const { body: procesada } = await procesar(id, { metodoDevolucion: 'TIENDA_ONLINE', referencia: 'Orden 1043' }).expect(200);
      expect(procesada.datos).toMatchObject({
        estado: 'PROCESADA',
        metodoDevolucion: 'TIENDA_ONLINE',
        referenciaReintegro: 'Orden 1043',
        reintegroPendiente: false,
      });
    });
  });

  describe('ventas mayoristas', () => {
    let clienteId: number;

    beforeEach(async () => {
      const { body } = await con(api().post('/api/clientes-mayoristas'))
        .send({
          razonSocial: 'Regalería del Litoral S.R.L.',
          cuit: '20-12345678-6',
          condicionIva: 'RESPONSABLE_INSCRIPTO',
          emailFacturacion: 'facturas@litoral.test',
          limiteCredito: 50000,
          plazoPagoDefault: 30,
          telefono: '0341 455-1234',
          direccionFiscal: DIRECCION,
          direccionEntrega: DIRECCION,
          usuarioId: null,
        })
        .expect(201);
      clienteId = body.datos.id;
    });

    /** Venta mayorista de cuatro unidades a $4.000 ($16.000): $6.000 pagados y dos cuotas de $5.000 pendientes. */
    const ventaMayorista = async () => {
      const hoy = diaEnArgentina();
      const { body } = await con(api().post('/api/ventas/mayoristas'))
        .send({
          clienteMayoristaId: clienteId,
          medioPago: 'EFECTIVO',
          lineas: [{ varianteId: e.variantes[0], cantidad: 4, precioUnitario: 4000 }],
          cuotas: [
            { importe: 6000, fechaVencimiento: hoy, pagada: true },
            { importe: 5000, fechaVencimiento: sumarDias(hoy, 30) },
            { importe: 5000, fechaVencimiento: sumarDias(hoy, 60) },
          ],
        })
        .expect(201);
      return { ventaId: body.datos.id as number, lineaId: body.datos.lineas[0].id as number };
    };

    it('no se reintegra una venta pendiente de facturación: se factura antes', async () => {
      const { ventaId, lineaId } = await ventaMayorista();
      const { body } = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'OTRO' }]).expect(201);
      const id = body.datos[0].id;
      await aprobar(id);
      await recibir(id);
      expect((await procesar(id).expect(409)).body.code).toBe('DEVOLUCION_VENTA_PENDIENTE_FACTURACION');

      await con(api().post('/api/comprobantes/facturar')).send({ ventaId }).expect(201);
      await procesar(id).expect(200);
    });

    it('la devolución cancela las cuotas pendientes desde la última y reintegra solo el sobrante', async () => {
      const { ventaId, lineaId } = await ventaMayorista();
      await con(api().post('/api/comprobantes/facturar')).send({ ventaId }).expect(201);
      // Tres unidades: $12.000; cancelan las dos cuotas de $5.000 y quedan $2.000 para reintegrar
      const { body } = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 3, motivo: 'OTRO' }]).expect(201);
      const id = body.datos[0].id;
      await aprobar(id);
      const { body: recibidaBody } = await recibir(id);
      expect(recibidaBody.datos.importeImputadoCuotas).toBe(10000);

      const { body: procesada } = await procesar(id).expect(200);
      expect(procesada.datos).toMatchObject({ estado: 'PROCESADA', importeImputadoCuotas: 10000 });
      const cuotas = await fork().find(Cuota, { venta: ventaId }, { orderBy: { numeroCuota: 'asc' } });
      // Lo cancelado se acredita a la cuota sin figurar como cobrado: no entró dinero
      expect(cuotas.map((c) => [c.importeCobrado, c.importeAcreditado, c.fechaPago !== null])).toEqual([
        [600000, 0, true],
        [0, 500000, true],
        [0, 500000, true],
      ]);
      // La referencia de la devolución no se toma como un cobro del procesador
      expect(cuotas.map((c) => c.referenciaPagoExterna ?? null)).toEqual([null, null, null]);
    });

    it('una devolución menor que la última cuota la cancela en parte', async () => {
      const { ventaId, lineaId } = await ventaMayorista();
      await con(api().post('/api/comprobantes/facturar')).send({ ventaId }).expect(201);
      const { body } = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'OTRO' }]).expect(201);
      const id = body.datos[0].id;
      await aprobar(id);
      await recibir(id);
      await procesar(id).expect(200);
      const cuotas = await fork().find(Cuota, { venta: ventaId }, { orderBy: { numeroCuota: 'asc' } });
      expect(cuotas.map((c) => [c.importeCobrado, c.importeAcreditado, c.fechaPago !== null])).toEqual([
        [600000, 0, true],
        [0, 0, false],
        [0, 400000, false],
      ]);
    });
  });

  describe('Cruce con la nota de crédito directa (decisiones de implementación, DEVOLUCIÓN)', () => {
    const notaDirecta = (ventaId: number, lineaId: number, cantidad: number, cambios: Record<string, unknown> = {}) =>
      con(api().post('/api/comprobantes/nota-credito')).send({
        ventaId,
        clase: 'DEVOLUCION',
        motivo: 'CAMBIO_OPINION',
        lineas: [{ lineaVentaId: lineaId, cantidad, cantidadAlStock: cantidad }],
        formaReintegro: 'DINERO_EFECTIVO',
        ...cambios,
      });
    const notas = (ventaId: number) =>
      fork().find(Comprobante, { venta: ventaId, tipo: TipoComprobante.NOTA_CREDITO }, { orderBy: { id: 'asc' } });

    it('RNS-DEV-03: las unidades acreditadas por una nota directa no se solicitan de nuevo ni vuelven dos veces al stock', async () => {
      const { ventaId, lineaId } = await venta();
      await notaDirecta(ventaId, lineaId, 2).expect(201);
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
      // La venta quedó con devolución total: ya no admite solicitudes
      expect((await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'DEFECTO_FABRICACION' }]).expect(409))
        .body.code).toBe('DEVOLUCION_VENTA_NO_ENTREGADA');
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
      expect((await notas(ventaId)).map((n) => n.importeTotal)).toEqual([900000]);
    });

    it('RNS-DEV-03: una nota directa por una unidad deja solicitar solo la otra, que completa la línea y la venta', async () => {
      const { ventaId, lineaId } = await venta();
      await notaDirecta(ventaId, lineaId, 1).expect(201);
      const { body: datos } = await con(api().get(`${RUTA}/ventas/${ventaId}`)).expect(200);
      expect(datos.datos.lineas[0]).toMatchObject({ solicitada: 1, devueltasPorNota: 1, devolvible: 1 });
      const excedida = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 2, motivo: 'DEFECTO_FABRICACION' }]);
      expect(excedida.body.code).toBe('DEVOLUCION_CANTIDAD_EXCEDIDA');

      const { body } = await solicitar(ventaId, [
        { lineaVentaId: lineaId, cantidad: 1, motivo: 'DEFECTO_FABRICACION' },
      ]).expect(201);
      expect(body.datos[0].importeReembolso).toBe(4500);
      const id = body.datos[0].id;
      await aprobar(id);
      await recibir(id);
      await procesar(id).expect(200);

      expect(await e.disponible(e.variantes[0]!)).toBe(10);
      expect((await notas(ventaId)).reduce((total, n) => total + n.importeTotal, 0)).toBe(900000);
      const { body: detalle } = await e.obtener(ventaId).expect(200);
      expect(detalle.datos.estado).toBe('DEVOLUCION_TOTAL');
      expect(detalle.datos.lineas[0]).toMatchObject({ estado: 'DEVOLUCION_TOTAL', cantidadDevuelta: 2 });
    });

    it('RNS-DEV-03: con una solicitud en curso, la nota directa no toma sus unidades ni su importe', async () => {
      const { ventaId, lineaId } = await venta();
      await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 2, motivo: 'DEFECTO_FABRICACION' }]).expect(201);

      const acreditacion = (await con(api().get(`/api/comprobantes/nota-credito/venta/${ventaId}`)).expect(200)).body.datos;
      expect(acreditacion.lineas[0]).toMatchObject({ devueltas: 2, enTramite: 2 });
      expect(acreditacion).toMatchObject({ saldo: 0, motivo: 'SIN_SALDO' });
      const unidades = await notaDirecta(ventaId, lineaId, 1);
      expect(unidades.status).toBe(409);
      const ajuste = await con(api().post('/api/comprobantes/nota-credito')).send({
        ventaId,
        clase: 'AJUSTE',
        motivo: 'DESCUENTO',
        detalle: 'Bonificación por demora.',
        importe: 100,
        formaReintegro: 'DINERO_EFECTIVO',
      });
      expect(ajuste.status).toBe(409);
      expect(await notas(ventaId)).toHaveLength(0);
    });

    it('RNS-DEV-09: el envío acreditado por una nota directa no se reembolsa de nuevo en la devolución', async () => {
      const ids = await ventaConEnvio();
      await notaDirecta(ids.ventaId, ids.lineaId, 1, { acreditaEnvio: true }).expect(201);
      const { body } = await solicitar(ids.ventaId, [
        { lineaVentaId: ids.lineaId, cantidad: 1, motivo: 'DANADO_EN_ENVIO' },
      ]).expect(201);
      const evaluada = await aprobar(body.datos[0].id, { reembolsaEnvio: true });
      expect(evaluada.body.datos.importeEnvioReembolsado).toBe(0);
    });
  });

  describe('Plazo de arrepentimiento (decisiones de implementación, POLITICA_DEVOLUCION)', () => {
    it('RNS-DEV-07: una venta a distancia admite el arrepentimiento en su plazo, aunque la política del local sea 0', async () => {
      await fork().nativeUpdate(PoliticaDevolucion, { id: { $gt: 0 } }, { diasHastaSinMotivo: 0 });
      await cambiarCanal(contexto, NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const { ventaId, lineaId } = await venta({ canal: 'REDES_SOCIALES' });
      await fork().nativeUpdate(Venta, { id: ventaId }, { diasArrepentimiento: 10 });
      await entregadaHace(ventaId, 5);
      const { body: datos } = await con(api().get(`${RUTA}/ventas/${ventaId}`)).expect(200);
      expect(datos.datos.diasSinMotivo).toBe(10);
      await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'CAMBIO_OPINION' }]).expect(201);

      await entregadaHace(ventaId, 11);
      const fuera = await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'CAMBIO_OPINION' }]);
      expect(fuera.body.code).toBe('DEVOLUCION_FUERA_DE_PLAZO');
      // Los motivos imputables al negocio no tienen plazo
      await solicitar(ventaId, [{ lineaVentaId: lineaId, cantidad: 1, motivo: 'PRODUCTO_EQUIVOCADO' }]).expect(201);
    });

    it('RNS-DEV-07: con pedido, el plazo corre desde su entrega y no desde la venta', async () => {
      const ids = await ventaConEnvio();
      await fork().nativeUpdate(Venta, { id: ids.ventaId }, { diasArrepentimiento: 10 });
      await entregadaHace(ids.ventaId, 30);
      await fork().nativeUpdate(Pedido, { venta: ids.ventaId }, {
        estado: 'ENTREGADO' as never,
        fechaEntrega: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      });
      const { body: datos } = await con(api().get(`${RUTA}/ventas/${ids.ventaId}`)).expect(200);
      expect(datos.datos).toMatchObject({ diasDesdeEntrega: 3, diasSinMotivo: 10 });
      await solicitar(ids.ventaId, [{ lineaVentaId: ids.lineaId, cantidad: 1, motivo: 'CAMBIO_OPINION' }]).expect(201);
      const { body: venta } = await e.obtener(ids.ventaId).expect(200);
      expect(venta.datos.arrepentimiento).toMatchObject({ dias: 10, vigente: true, hasta: expect.any(String) });
    });
  });

  it('una venta con devoluciones en curso no se cancela', async () => {
    const { ventaId, id } = await solicitada();
    const { body } = await con(api().post(`/api/ventas/${ventaId}/cancelar`)).expect(409);
    expect(body.code).toBe('DEVOLUCION_EN_CURSO');
    await accion(id, 'evaluar', { devolucionAprobada: false, observaciones: 'Sin defecto.' }).expect(200);
    await con(api().post(`/api/ventas/${ventaId}/cancelar`)).expect(200);
  });
});
