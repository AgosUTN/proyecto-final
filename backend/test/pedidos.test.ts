import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { NombreCanalVenta } from '../src/modules/canales-venta/canal-venta.entity';
import { Pedido } from '../src/modules/pedidos/pedido.entity';
import { TarifaEnvio } from '../src/modules/tarifas-envio/tarifa-envio.entity';
import { tarifasEnvioService } from '../src/modules/tarifas-envio/tarifas-envio.service';
import { Venta } from '../src/modules/ventas/venta.entity';
import { Provincia } from '../src/shared/direccion';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { cambiarCanal, ENTREGA, prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

const BULTO = { pesoKg: 1.2, largoCm: 30, anchoCm: 20, altoCm: 15, valorDeclarado: 9000 };

describe('Pedidos', () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;

  beforeEach(async () => {
    e = await prepararEscenarioDeVentas(contexto);
    await cambiarCanal(contexto, NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
    await contexto.enContexto(() => tarifasEnvioService.asegurarCatalogo());
    await contexto.orm.em.fork().nativeUpdate(TarifaEnvio, { provincia: Provincia.SANTA_FE }, { diasEntrega: 3 });
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T, cookie = e.cookie) =>
    solicitud.set('Cookie', cookie);
  const api = () => request(contexto.app);
  /** Registra una venta por redes sociales con envío y devuelve el id de su pedido. */
  const ventaConEnvio = async (entrega: Record<string, unknown> = ENTREGA) => {
    const { body } = await e.registrar({ canal: 'REDES_SOCIALES', totalEnvio: 1500, entrega }).expect(201);
    const pedido = await contexto.orm.em.fork().findOneOrFail(Pedido, { venta: body.datos.id });
    return { ventaId: body.datos.id as number, pedidoId: pedido.id };
  };
  const accion = (pedidoId: number, nombre: string, cuerpo: object = {}) =>
    con(api().post(`/api/pedidos/${pedidoId}/${nombre}`)).send(cuerpo);
  const cargarBultos = (pedidoId: number, bultos: object[] = [BULTO]) =>
    con(api().put(`/api/pedidos/${pedidoId}/bultos`)).send({ bultos });
  const despachado = async () => {
    const ids = await ventaConEnvio();
    await cargarBultos(ids.pedidoId).expect(200);
    await accion(ids.pedidoId, 'preparar').expect(200);
    await accion(ids.pedidoId, 'despachar', { operadorLogistico: 'PROPIO' }).expect(200);
    return ids;
  };
  const estadoVenta = async (ventaId: number) => (await contexto.orm.em.fork().findOneOrFail(Venta, ventaId)).estado;

  it('RNS-ENV-01 y RNS-ENV-04: la venta con envío crea su pedido con los datos de entrega y la fecha estimada', async () => {
    const { ventaId, pedidoId } = await ventaConEnvio({
      ...ENTREGA,
      emailDestinatario: 'Lucia@Correo.test',
      tipoDocumento: 'DNI',
      numeroDocumento: '30123456',
    });
    const { body } = await con(api().get(`/api/pedidos/${pedidoId}`)).expect(200);
    expect(body.datos).toMatchObject({
      ventaId,
      venta: `V-${String(ventaId).padStart(5, '0')}`,
      canal: 'REDES_SOCIALES',
      estado: 'PENDIENTE_PREPARACION',
      estadoVenta: 'COMPLETADA',
      nombreDestinatario: 'Lucía Fernández',
      telefonoContacto: '341 555-0142',
      emailDestinatario: 'lucia@correo.test',
      tipoDocumento: 'DNI',
      numeroDocumento: '30123456',
      direccionDestino: ENTREGA.direccion,
      fechaEntregaEstimada: sumarDias(diaEnArgentina(), 3),
      totalEnvio: 1500,
      valorLineas: 9000,
      operadorLogistico: null,
      bultos: 0,
      unidades: 2,
    });
    expect(body.datos.lineas).toEqual([expect.objectContaining({ cantidad: 2, subtotal: 9000 })]);
    // El detalle de la venta conserva los datos de entrega que copió el pedido
    const { body: venta } = await e.obtener(ventaId).expect(200);
    expect(venta.datos.entrega).toMatchObject({ tipoDocumento: 'DNI', numeroDocumento: '30123456' });
  });

  it('una venta sin envío no crea pedido', async () => {
    await e.registrar().expect(201);
    expect(await contexto.orm.em.fork().count(Pedido)).toBe(0);
  });

  it('RNS-ENV-06: el tipo y el número del documento del destinatario se informan juntos', async () => {
    const { body } = await e
      .registrar({ canal: 'REDES_SOCIALES', entrega: { ...ENTREGA, tipoDocumento: 'CUIT' } })
      .expect(400);
    expect(body.campos).toEqual({ 'entrega.numeroDocumento': 'REQUERIDO' });
  });

  it('RNS-ENV-15: propone un bulto con el valor de las líneas; sin peso ni medidas en el catálogo, quedan vacíos', async () => {
    const { pedidoId } = await ventaConEnvio();
    const { body } = await con(api().get(`/api/pedidos/${pedidoId}/bulto-propuesto`)).expect(200);
    expect(body.datos).toEqual({ pesoKg: null, largoCm: null, anchoCm: null, altoCm: null, valorDeclarado: 9000 });
  });

  it('RNS-ENV-08 y RNS-ENV-07: se prepara con al menos un bulto y registra a quien la confirma', async () => {
    const { pedidoId } = await ventaConEnvio();
    expect((await accion(pedidoId, 'preparar').expect(409)).body.code).toBe('PEDIDO_SIN_BULTOS');

    const { body: conBultos } = await cargarBultos(pedidoId, [
      { ...BULTO, valorDeclarado: 5000 },
      { ...BULTO, valorDeclarado: 4000 },
    ]).expect(200);
    expect(conBultos.datos.detalleBultos).toHaveLength(2);

    const { body } = await accion(pedidoId, 'preparar').expect(200);
    expect(body.datos).toMatchObject({ estado: 'PREPARADO', preparadoPor: 'prueba', bultos: 2 });
    expect(body.datos.fechaFinPreparacion).not.toBeNull();
    // Después de la preparación, los bultos se conservan
    expect((await cargarBultos(pedidoId).expect(409)).body.code).toBe('PEDIDO_BULTOS_NO_EDITABLES');
  });

  it('RNS-ENV-09: la suma de los valores declarados no supera la de las líneas', async () => {
    const { pedidoId } = await ventaConEnvio();
    const { body } = await cargarBultos(pedidoId, [BULTO, { ...BULTO, valorDeclarado: 0.01 }]).expect(409);
    expect(body).toMatchObject({ code: 'PEDIDO_VALOR_DECLARADO_EXCEDIDO', campos: { bultos: 'PEDIDO_VALOR_DECLARADO_EXCEDIDO' } });
  });

  it('valida el peso y las medidas de cada bulto', async () => {
    const { pedidoId } = await ventaConEnvio();
    const { body } = await cargarBultos(pedidoId, [{ ...BULTO, pesoKg: 0, altoCm: 1.234 }]).expect(400);
    expect(body.campos).toMatchObject({ 'bultos.0.pesoKg': 'FUERA_DE_RANGO', 'bultos.0.altoCm': 'FORMATO_INVALIDO' });
  });

  it('RNS-ENV-02: solo se despacha un pedido preparado, con su operador logístico', async () => {
    const { pedidoId } = await ventaConEnvio();
    expect((await accion(pedidoId, 'despachar', { operadorLogistico: 'PROPIO' }).expect(409)).body.code).toBe(
      'PEDIDO_NO_DESPACHABLE',
    );
    await cargarBultos(pedidoId).expect(200);
    await accion(pedidoId, 'preparar').expect(200);
    const { body } = await accion(pedidoId, 'despachar', {
      operadorLogistico: 'ANDREANI',
      codigoSeguimiento: 'AND-000123',
      costoEnvioOperador: 1320.5,
    }).expect(200);
    expect(body.datos).toMatchObject({
      estado: 'DESPACHADO',
      operadorLogistico: 'ANDREANI',
      codigoSeguimiento: 'AND-000123',
      costoEnvioOperador: 1320.5,
    });
    expect(body.datos.fechaDespacho).not.toBeNull();
  });

  it('RNS-ENV-16: al registrar la entrega del pedido, la venta pasa a ENTREGADA', async () => {
    const { ventaId, pedidoId } = await despachado();
    const { body } = await accion(pedidoId, 'entregar').expect(200);
    expect(body.datos).toMatchObject({ estado: 'ENTREGADO', estadoVenta: 'ENTREGADA' });
    expect(body.datos.fechaEntrega).not.toBeNull();
    expect(await estadoVenta(ventaId)).toBe('ENTREGADA');
    expect((await accion(pedidoId, 'entregar').expect(409)).body.code).toBe('PEDIDO_NO_ENTREGABLE');
  });

  it('RNS-MOV-07: el stock reserva las unidades del pedido hasta su despacho', async () => {
    const reservada = async () => {
      const { body } = await con(api().get(`/api/stock/${e.variantes[0]}`)).expect(200);
      return body.datos.reservada as number;
    };
    const { pedidoId } = await ventaConEnvio();
    expect(await reservada()).toBe(2);
    const listado = await con(api().get('/api/stock').query({ q: 'Copa' })).expect(200);
    expect(listado.body.datos.find((f: { varianteId: number }) => f.varianteId === e.variantes[0]).reservada).toBe(2);

    await cargarBultos(pedidoId).expect(200);
    await accion(pedidoId, 'preparar').expect(200);
    expect(await reservada()).toBe(2);
    await accion(pedidoId, 'despachar', { operadorLogistico: 'PROPIO' }).expect(200);
    expect(await reservada()).toBe(0);
  });

  it('un pedido no entregado se despacha nuevamente', async () => {
    const { pedidoId } = await despachado();
    expect((await accion(pedidoId, 'reintentar').expect(409)).body.code).toBe('PEDIDO_NO_REINTENTABLE');
    await accion(pedidoId, 'no-entregado').expect(200);
    const { body } = await accion(pedidoId, 'reintentar').expect(200);
    expect(body.datos.estado).toBe('DESPACHADO');
  });

  describe('Cancelación de la venta', () => {
    const cancelar = (ventaId: number) => con(api().post(`/api/ventas/${ventaId}/cancelar`));

    it('RNS-VENTA-16: no cancela la venta con el pedido despachado', async () => {
      const { ventaId, pedidoId } = await despachado();
      const { body } = await cancelar(ventaId).expect(409);
      expect(body.code).toBe('PEDIDO_DESPACHADO');
      expect(await estadoVenta(ventaId)).toBe('COMPLETADA');
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
      expect((await contexto.orm.em.fork().findOneOrFail(Pedido, pedidoId)).estado).toBe('DESPACHADO');
    });

    it('RNS-ENV-03: cancela el pedido preparado y conserva sus bultos', async () => {
      const { ventaId, pedidoId } = await ventaConEnvio();
      await cargarBultos(pedidoId).expect(200);
      await accion(pedidoId, 'preparar').expect(200);
      await cancelar(ventaId).expect(200);
      const { body } = await con(api().get(`/api/pedidos/${pedidoId}`)).expect(200);
      expect(body.datos).toMatchObject({ estado: 'CANCELADO', estadoVenta: 'CANCELADA', bultos: 1 });
    });

    it('la venta con el pedido no entregado se cancela y el pedido pasa a CANCELADO', async () => {
      const { ventaId, pedidoId } = await despachado();
      await accion(pedidoId, 'no-entregado').expect(200);
      await cancelar(ventaId).expect(200);
      expect((await contexto.orm.em.fork().findOneOrFail(Pedido, pedidoId)).estado).toBe('CANCELADO');
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
    });
  });

  describe('Modificación', () => {
    const editar = (pedidoId: number, cambios: object = {}) =>
      con(api().put(`/api/pedidos/${pedidoId}`)).send({
        fechaEntregaEstimada: sumarDias(diaEnArgentina(), 3),
        observaciones: null,
        codigoSeguimiento: null,
        costoEnvioOperador: null,
        ...cambios,
      });

    it('la fecha estimada se modifica hasta el despacho; el seguimiento y el costo, desde el despacho', async () => {
      const { pedidoId } = await ventaConEnvio();
      const nueva = sumarDias(diaEnArgentina(), 6);
      const { body } = await editar(pedidoId, { fechaEntregaEstimada: nueva, observaciones: 'Tocar timbre B.' }).expect(200);
      expect(body.datos).toMatchObject({ fechaEntregaEstimada: nueva, observaciones: 'Tocar timbre B.' });
      expect(
        (await editar(pedidoId, { fechaEntregaEstimada: nueva, codigoSeguimiento: 'X1' }).expect(409)).body.code,
      ).toBe('PEDIDO_ENVIO_ANTES_DEL_DESPACHO');

      await cargarBultos(pedidoId).expect(200);
      await accion(pedidoId, 'preparar').expect(200);
      await accion(pedidoId, 'despachar', { operadorLogistico: 'PROPIO' }).expect(200);
      expect((await editar(pedidoId).expect(409)).body.code).toBe('PEDIDO_FECHA_ESTIMADA_NO_EDITABLE');
      const { body: despachado } = await editar(pedidoId, {
        fechaEntregaEstimada: nueva,
        codigoSeguimiento: 'R-77',
        costoEnvioOperador: 900,
      }).expect(200);
      expect(despachado.datos).toMatchObject({ codigoSeguimiento: 'R-77', costoEnvioOperador: 900 });
    });
  });

  it('filtra el pedido de una venta', async () => {
    const { ventaId, pedidoId } = await ventaConEnvio();
    await ventaConEnvio();
    const { body } = await con(api().get('/api/pedidos').query({ ventaId })).expect(200);
    expect(body.datos.map((p: { id: number }) => p.id)).toEqual([pedidoId]);
  });

  it('lista los pedidos con búsqueda por número de venta y filtro por estado', async () => {
    const primero = await ventaConEnvio();
    await ventaConEnvio();
    const numero = `V-${String(primero.ventaId).padStart(5, '0')}`;
    const { body } = await con(api().get('/api/pedidos').query({ q: numero })).expect(200);
    expect(body.total).toBe(1);
    expect(body.datos[0]).toMatchObject({ id: primero.pedidoId, localidad: 'Rosario', provincia: 'SANTA_FE', demorado: false });

    await cargarBultos(primero.pedidoId).expect(200);
    await accion(primero.pedidoId, 'preparar').expect(200);
    const { body: preparados } = await con(api().get('/api/pedidos').query({ estado: 'PREPARADO' })).expect(200);
    expect(preparados.datos.map((p: { id: number }) => p.id)).toEqual([primero.pedidoId]);
  });

  it('exige el permiso de gestionar pedidos', async () => {
    await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar'] });
    const cookie = await iniciarSesion(contexto.app, 'vendedora');
    await con(api().get('/api/pedidos'), cookie).expect(403);
  });
});
