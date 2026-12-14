import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NombreCanalVenta } from '../src/modules/canales-venta/canal-venta.entity';
import { Comprobante } from '../src/modules/comprobantes/comprobante.entity';
import { ERRORES as ERRORES_PAGOS } from '../src/modules/pagos/pagos.errors';
import { pagosService } from '../src/modules/pagos/pagos.service';
import { EstadoCobro } from '../src/modules/pagos/procesador-pagos';
import { MovimientoStock, TipoMovimientoStock } from '../src/modules/stock/movimiento-stock.entity';
import { Cuota } from '../src/modules/ventas/cuota.entity';
import { EstadoLineaVenta, LineaVenta } from '../src/modules/ventas/linea-venta.entity';
import { EstadoVenta, Venta } from '../src/modules/ventas/venta.entity';
import { registrarManejadorDeVenta } from '../src/shared/db/eventos-venta';
import { estaEnUso } from '../src/shared/db/uso';
import { ApiError } from '../src/shared/http/api-error';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { cambiarCanal, ENTREGA, prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

describe('Cancelación de ventas', () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;
  const quitar: (() => void)[] = [];

  beforeEach(async () => {
    e = await prepararEscenarioDeVentas(contexto);
  });
  afterEach(() => {
    while (quitar.length) quitar.pop()!();
    vi.restoreAllMocks();
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', e.cookie);
  const cancelar = (ventaId: number, cookie = e.cookie) =>
    request(contexto.app).post(`/api/ventas/${ventaId}/cancelar`).set('Cookie', cookie);
  const confirmar = (ventaId: number) => con(request(contexto.app).post(`/api/ventas/${ventaId}/confirmar-cobro`));
  const estadoDe = async (ventaId: number) => (await contexto.orm.em.fork().findOneOrFail(Venta, ventaId)).estado;
  const fijarEstado = (ventaId: number, estado: EstadoVenta) =>
    contexto.orm.em.fork().nativeUpdate(Venta, { id: ventaId }, { estado });
  const reversiones = () =>
    contexto.orm.em.fork().find(MovimientoStock, { tipo: TipoMovimientoStock.REVERSION_VENTA }, { orderBy: { id: 'asc' } });
  /** Sesión de quien registra ventas pero no cancela las ya cobradas. */
  const sesionVendedora = async () => {
    await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar'] });
    return iniciarSesion(contexto.app, 'vendedora');
  };

  describe('Venta cobrada', () => {
    it('RNS-VENTA-16 y RNS-VMO-04: cancela la venta entregada sin pedido y reversa su stock', async () => {
      const { body: venta } = await e
        .registrar({
          lineas: [
            { varianteId: e.variantes[0], cantidad: 2 },
            { varianteId: e.variantes[1], cantidad: 3 },
          ],
        })
        .expect(201);
      expect(venta.datos.estado).toBe('ENTREGADA');
      expect(await e.disponible(e.variantes[1]!)).toBe(0);

      const { body } = await cancelar(venta.datos.id).expect(200);
      expect(body.datos.estado).toBe('CANCELADA');
      expect(body.datos.lineas.map((l: { estado: string }) => l.estado)).toEqual(['CANCELADA', 'CANCELADA']);
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
      expect(await e.disponible(e.variantes[1]!)).toBe(3);

      // RNS-VMO-04: un movimiento de reversión por línea, con cantidad positiva; los de venta no se modifican
      const movimientos = await reversiones();
      expect(movimientos.map((m) => [m.variante.id, m.cantidad]).sort()).toEqual(
        [
          [e.variantes[0], 2],
          [e.variantes[1], 3],
        ].sort(),
      );
      const fork = contexto.orm.em.fork();
      for (const linea of await fork.find(LineaVenta, { venta: venta.datos.id })) {
        expect(await fork.count(MovimientoStock, { lineaVenta: linea.id })).toBe(2);
      }
      expect(await fork.count(MovimientoStock, { tipo: TipoMovimientoStock.VENTA_MOSTRADOR })).toBe(2);
    });

    it('RNS-VENTA-16: documenta la cancelación con la nota de crédito del ticket', async () => {
      const { body: venta } = await e.registrar().expect(201);
      const { body } = await cancelar(venta.datos.id).expect(200);
      expect(body.datos.comprobantes).toEqual([
        expect.objectContaining({ tipo: 'TICKET', importeTotal: 9000 }),
        expect.objectContaining({
          tipo: 'NOTA_CREDITO',
          letra: 'NO_APLICA',
          importeTotal: 9000,
          comprobanteOriginalId: venta.datos.comprobantes[0].id,
        }),
      ]);
    });

    it('RNS-VENTA-16: si la venta tiene factura, la nota de crédito referencia la factura', async () => {
      const { body: venta } = await e.registrar().expect(201);
      const { body: factura } = await con(request(contexto.app).post('/api/comprobantes/facturar'))
        .send({ ventaId: venta.datos.id })
        .expect(201);
      const { body } = await cancelar(venta.datos.id).expect(200);
      expect(body.datos.comprobantes.at(-1)).toMatchObject({
        denominacion: 'Nota de crédito B 00001-00000001',
        comprobanteOriginalId: factura.datos.id,
        importeTotal: 9000,
      });
      expect(body.datos.estadoFacturacion).toBe('FACTURADA');
    });

    it('RNS-VENTA-16: cancela la venta completada cuyo pedido no fue despachado', async () => {
      await cambiarCanal(contexto, NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const { body: venta } = await e.registrar({ canal: 'REDES_SOCIALES', totalEnvio: 1500, entrega: ENTREGA }).expect(201);
      expect(venta.datos.estado).toBe('COMPLETADA');
      const { body } = await cancelar(venta.datos.id).expect(200);
      expect(body.datos.estado).toBe('CANCELADA');
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
    });

    it('RNS-VENTA-16: no cancela la venta entregada con pedido', async () => {
      await cambiarCanal(contexto, NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const { body: venta } = await e.registrar({ canal: 'REDES_SOCIALES', entrega: ENTREGA }).expect(201);
      await fijarEstado(venta.datos.id, EstadoVenta.ENTREGADA);
      const { body } = await cancelar(venta.datos.id).expect(409);
      expect(body.code).toBe('VENTA_PEDIDO_ENTREGADO');
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
    });

    it('RNS-VENTA-05: no cancela una venta ya cancelada ni una con devoluciones', async () => {
      const { body: venta } = await e.registrar().expect(201);
      await cancelar(venta.datos.id).expect(200);
      expect((await cancelar(venta.datos.id).expect(409)).body.code).toBe('VENTA_NO_CANCELABLE');
      expect(await reversiones()).toHaveLength(1);

      const { body: otra } = await e.registrar().expect(201);
      for (const estado of [EstadoVenta.DEVOLUCION_PARCIAL, EstadoVenta.DEVOLUCION_TOTAL]) {
        await fijarEstado(otra.datos.id, estado);
        expect((await cancelar(otra.datos.id).expect(409)).body.code).toBe('VENTA_NO_CANCELABLE');
      }
      await cancelar(999_999).expect(404);
    });

    it('reintegra el cobro hecho por el procesador de pagos', async () => {
      const reintegrar = vi.spyOn(pagosService, 'reintegrar');
      const { body: pendiente } = await e.registrar({ medioPago: 'DEBITO' }).expect(201);
      await confirmar(pendiente.datos.id).expect(200);
      const cuota = await contexto.orm.em.fork().findOneOrFail(Cuota, { venta: pendiente.datos.id });

      await cancelar(pendiente.datos.id).expect(200);
      expect(reintegrar).toHaveBeenCalledExactlyOnceWith(cuota.referenciaPagoExterna, 900_000);
      // La venta en efectivo no tiene cobro que reintegrar
      const { body: efectivo } = await e.registrar().expect(201);
      await cancelar(efectivo.datos.id).expect(200);
      expect(reintegrar).toHaveBeenCalledOnce();
    });

    it('si el procesador no reintegra el cobro, la venta no se cancela', async () => {
      const { body: pendiente } = await e.registrar({ medioPago: 'DEBITO' }).expect(201);
      await confirmar(pendiente.datos.id).expect(200);
      vi.spyOn(pagosService, 'reintegrar').mockResolvedValue(null);

      const { body } = await cancelar(pendiente.datos.id).expect(409);
      expect(body.code).toBe('VENTA_REINTEGRO_RECHAZADO');
      expect(await estadoDe(pendiente.datos.id)).toBe('ENTREGADA');
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
      expect(await reversiones()).toHaveLength(0);
      expect(await contexto.orm.em.fork().count(Comprobante, { venta: pendiente.datos.id })).toBe(1);
    });

    it('si un módulo impide la cancelación, la venta no se cancela', async () => {
      const { body: venta } = await e.registrar().expect(201);
      quitar.push(
        registrarManejadorDeVenta({
          evento: 'CANCELADA',
          modulo: 'prueba',
          manejar: async () => {
            throw new ApiError({ status: 409, code: 'PEDIDO_DESPACHADO', mensaje: 'El pedido ya fue despachado.' });
          },
        }),
      );
      const { body } = await cancelar(venta.datos.id).expect(409);
      expect(body.code).toBe('PEDIDO_DESPACHADO');
      expect(await estadoDe(venta.datos.id)).toBe('ENTREGADA');
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
    });

    it('requiere el permiso de cancelar ventas', async () => {
      const { body: venta } = await e.registrar().expect(201);
      const { body } = await cancelar(venta.datos.id, await sesionVendedora()).expect(403);
      expect(body.code).toBe('SIN_PERMISO');
      expect(await estadoDe(venta.datos.id)).toBe('ENTREGADA');

      await crearUsuario(contexto.orm, { nombreUsuario: 'deposito', permisos: ['stock:leer', 'ventas:leer'] });
      await cancelar(venta.datos.id, await iniciarSesion(contexto.app, 'deposito')).expect(403);
    });
  });

  describe('Venta pendiente', () => {
    it('RNS-VENTA-05 y RNS-VMO-04: se cancela sin movimientos de stock ni nota de crédito', async () => {
      // El procesador simulado rechaza los importes terminados en ,99
      const { body: venta } = await e
        .registrar({ medioPago: 'DEBITO', lineas: [{ varianteId: e.variantes[0], cantidad: 1, precioUnitario: 1999.99 }] })
        .expect(201);
      await confirmar(venta.datos.id).expect(409);

      // CUU1.2, camino 2.a: la cancela quien la registró, sin el permiso de cancelar ventas
      const { body } = await cancelar(venta.datos.id, await sesionVendedora()).expect(200);
      expect(body.datos).toMatchObject({ estado: 'CANCELADA', comprobantes: [], cobroEnProceso: false });
      expect(body.datos.lineas[0].estado).toBe(EstadoLineaVenta.CANCELADA);
      expect(await contexto.orm.em.fork().count(MovimientoStock, { lineaVenta: { venta: venta.datos.id } })).toBe(0);
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
    });

    it('reintegra el cobro aprobado que no llegó a confirmarse', async () => {
      const reintegrar = vi.spyOn(pagosService, 'reintegrar');
      const { body: venta } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      const { body } = await cancelar(venta.datos.id).expect(200);
      expect(body.datos.estado).toBe('CANCELADA');
      expect(reintegrar).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^SIM-900000-/), 900_000);
    });

    /** El procesador informa los estados indicados, uno por consulta; el último se repite. */
    const informar = (...estados: EstadoCobro[]) =>
      vi.spyOn(pagosService, 'consultarEstado').mockImplementation(async (referencia) => ({
        referencia,
        estado: estados.length > 1 ? estados.shift()! : estados[0]!,
        importe: 900_000,
      }));

    it('D04: cancela primero el cobro en proceso, sin reintegro', async () => {
      const { body: venta } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      informar(EstadoCobro.PENDIENTE);
      const cancelarCobro = vi.spyOn(pagosService, 'cancelarCobro');
      const reintegrar = vi.spyOn(pagosService, 'reintegrar');
      const { body } = await cancelar(venta.datos.id).expect(200);
      expect(body.datos).toMatchObject({ estado: 'CANCELADA', cobroEnProceso: false, cobro: null });
      expect(cancelarCobro).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^SIM-900000-/));
      expect(reintegrar).not.toHaveBeenCalled();
      const cuota = await contexto.orm.em.fork().findOneOrFail(Cuota, { venta: venta.datos.id });
      expect(cuota).toMatchObject({ referenciaPagoExterna: null, codigoQrCobro: null, vencimientoCobro: null });
    });

    it('D04: si el comprador pagó mientras se cancelaba el cobro, lo reintegra', async () => {
      const { body: venta } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      informar(EstadoCobro.PENDIENTE, EstadoCobro.APROBADO);
      vi.spyOn(pagosService, 'cancelarCobro').mockResolvedValue(false);
      const reintegrar = vi.spyOn(pagosService, 'reintegrar').mockResolvedValue({ referencia: 'REF1', importe: 900_000 });
      const { body } = await cancelar(venta.datos.id).expect(200);
      expect(body.datos.estado).toBe('CANCELADA');
      expect(reintegrar).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^SIM-900000-/), 900_000);
    });

    it('no se cancela si el procesador no cancela el cobro ni informa su resultado', async () => {
      const { body: venta } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      informar(EstadoCobro.PENDIENTE);
      vi.spyOn(pagosService, 'cancelarCobro').mockResolvedValue(false);
      const { body } = await cancelar(venta.datos.id).expect(409);
      expect(body.code).toBe('VENTA_COBRO_EN_PROCESO');
      expect(await estadoDe(venta.datos.id)).toBe('PENDIENTE');
    });

    it('no se cancela si el procesador no está disponible', async () => {
      const { body: venta } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      vi.spyOn(pagosService, 'consultarEstado').mockRejectedValue(new ApiError(ERRORES_PAGOS.PROCESADOR_NO_DISPONIBLE));
      const { body } = await cancelar(venta.datos.id).expect(503);
      expect(body.code).toBe('PAGO_PROCESADOR_NO_DISPONIBLE');
      expect(await estadoDe(venta.datos.id)).toBe('PENDIENTE');
    });
  });

  describe('Usos que declara ventas', () => {
    it('una variante y un producto con líneas de venta están en uso, aun sin movimientos de stock', async () => {
      const enUso = (recurso: 'variante' | 'producto', id: number) => contexto.enContexto(() => estaEnUso(recurso, id));
      const fork = contexto.orm.em.fork();
      // Sin movimientos de stock, para aislar el uso que declara ventas
      await fork.nativeDelete(MovimientoStock, {});
      expect(await enUso('variante', e.variantes[1]!)).toBe(false);
      expect(await enUso('producto', e.productoId)).toBe(false);

      await e.registrar({ medioPago: 'DEBITO', lineas: [{ varianteId: e.variantes[1], cantidad: 1 }] }).expect(201);
      expect(await enUso('variante', e.variantes[1]!)).toBe(true);
      expect(await enUso('variante', e.variantes[0]!)).toBe(false);
      expect(await enUso('producto', e.productoId)).toBe(true);
    });

    it('un producto vendido se desactiva en lugar de eliminarse', async () => {
      await e.registrar().expect(201);
      const { body } = await con(request(contexto.app).delete(`/api/productos/${e.productoId}`)).expect(200);
      expect(body.datos).toEqual({ baja: 'logica' });
    });
  });
});
