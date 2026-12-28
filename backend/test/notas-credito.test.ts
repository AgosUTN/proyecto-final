import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArcaNoDisponible } from '../src/modules/arca/arca';
import { arcaService } from '../src/modules/arca/arca.service';
import { arcaSimulado } from '../src/modules/arca/arca-simulado';
import { NombreCanalVenta } from '../src/modules/canales-venta/canal-venta.entity';
import { ClienteMayorista } from '../src/modules/clientes-mayoristas/cliente-mayorista.entity';
import { Comprobante } from '../src/modules/comprobantes/comprobante.entity';
import { NotaCredito } from '../src/modules/comprobantes/nota-credito.entity';
import { pagosService } from '../src/modules/pagos/pagos.service';
import { MovimientoStock, TipoMovimientoStock } from '../src/modules/stock/movimiento-stock.entity';
import { Cuota } from '../src/modules/ventas/cuota.entity';
import { CondicionIva } from '../src/shared/condicion-iva';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { textoDelPdf } from './apoyo/pdf';
import {
  cambiarCanal,
  cambiarFiscales,
  DATOS_DE_FACTURA,
  ENTREGA,
  prepararEscenarioDeVentas,
  type EscenarioDeVentas,
} from './apoyo/ventas';

const RUTA = '/api/comprobantes';

/** Decisiones de implementación, COMPROBANTE, «Nota de crédito parcial». */
describe('Nota de crédito parcial', () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;

  beforeEach(async () => {
    e = await prepararEscenarioDeVentas(contexto);
    await cambiarFiscales(contexto, DATOS_DE_FACTURA);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', e.cookie);
  const facturar = async (ventaId: number, receptor?: Record<string, unknown>) =>
    (
      await con(request(contexto.app).post(`${RUTA}/facturar`))
        .send({ ventaId, ...(receptor && { receptor }) })
        .expect(201)
    ).body.datos;
  const emitir = (cuerpo: Record<string, unknown>) => con(request(contexto.app).post(`${RUTA}/nota-credito`)).send(cuerpo);
  const acreditacion = async (ventaId: number) =>
    (await con(request(contexto.app).get(`${RUTA}/nota-credito/venta/${ventaId}`)).expect(200)).body.datos;
  const detalle = async (ventaId: number) => (await e.obtener(ventaId).expect(200)).body.datos;
  const devoluciones = () =>
    contexto.orm.em.fork().find(MovimientoStock, { tipo: TipoMovimientoStock.DEVOLUCION }, { orderBy: { id: 'asc' } });
  const pdfDe = async (id: number) => {
    const { body } = await con(request(contexto.app).get(`${RUTA}/${id}/archivo`))
      .buffer(true)
      .parse((respuesta, listo) => {
        const partes: Buffer[] = [];
        respuesta.on('data', (parte: Buffer) => partes.push(parte));
        respuesta.on('end', () => listo(null, Buffer.concat(partes)));
      })
      .expect(200);
    return textoDelPdf(body as Buffer);
  };

  /** Venta de cuatro unidades de la primera variante y una de la segunda ($22.500), facturada. */
  const ventaFacturada = async (cambios: Record<string, unknown> = {}) => {
    const { body } = await e
      .registrar({
        lineas: [
          { varianteId: e.variantes[0], cantidad: 4 },
          { varianteId: e.variantes[1], cantidad: 1 },
        ],
        ...cambios,
      })
      .expect(201);
    const factura = await facturar(body.datos.id);
    return { venta: body.datos, factura };
  };
  const devolucion = (venta: { id: number; lineas: { id: number }[] }, cantidad: number, cambios: Record<string, unknown> = {}) => ({
    ventaId: venta.id,
    clase: 'DEVOLUCION',
    motivo: 'CAMBIO_OPINION',
    lineas: [{ lineaVentaId: venta.lineas[0]!.id, cantidad, cantidadAlStock: cantidad }],
    formaReintegro: 'DINERO_EFECTIVO',
    ...cambios,
  });
  const ajuste = (ventaId: number, importe: number, cambios: Record<string, unknown> = {}) => ({
    ventaId,
    clase: 'AJUSTE',
    motivo: 'DESCUENTO',
    detalle: 'Copa con una marca en la base.',
    importe,
    formaReintegro: 'DINERO_EFECTIVO',
    ...cambios,
  });

  describe('Devolución de productos', () => {
    it('RNS-DEV-01 y RNS-DEV-05: acredita las unidades devueltas sobre la factura y devuelve al stock las indicadas', async () => {
      const { venta, factura } = await ventaFacturada();
      expect(await e.disponible(e.variantes[0]!)).toBe(6);
      const { body } = await emitir(
        devolucion(venta, 2, { lineas: [{ lineaVentaId: venta.lineas[0].id, cantidad: 2, cantidadAlStock: 1 }] }),
      ).expect(201);
      expect(body.datos).toMatchObject({
        tipo: 'NOTA_CREDITO',
        letra: 'B',
        importeTotal: 9000,
        importeIva: 1561.98,
        importeNeto: 7438.02,
        comprobanteOriginalId: factura.id,
        tipoAutorizacion: 'CAE',
        saldo: null,
      });

      // Solo vuelve al stock lo que puede venderse de nuevo
      expect(await e.disponible(e.variantes[0]!)).toBe(7);
      expect((await devoluciones()).map((m) => [m.cantidad, m.motivo])).toEqual([[1, `Devolución de la venta ${venta.numero}`]]);

      const datos = await detalle(venta.id);
      expect(datos.estado).toBe('DEVOLUCION_PARCIAL');
      expect(datos.lineas.map((l: { estado: string; cantidadDevuelta: number }) => [l.estado, l.cantidadDevuelta])).toEqual([
        ['DEVOLUCION_PARCIAL', 2],
        ['VIGENTE', 0],
      ]);
      expect(datos.reintegrado).toBe(9000);
      expect(datos.comprobantes[1]).toMatchObject({ tipo: 'FACTURA', saldo: 13500, notaCredito: null });
      expect(datos.comprobantes[2]).toMatchObject({
        saldo: null,
        notaCredito: {
          clase: 'DEVOLUCION',
          motivo: 'CAMBIO_OPINION',
          usuario: 'prueba',
          importeReintegro: 9000,
          formaReintegro: 'DINERO_EFECTIVO',
          fechaReintegro: expect.any(String),
          reintegroPendiente: false,
        },
      });
    });

    it('varias notas acreditan exactamente el total de la factura y dejan la venta con devolución total', async () => {
      const { body } = await e
        .registrar({ lineas: [{ varianteId: e.variantes[0], cantidad: 3, precioUnitario: 33.33, descuentoAplicado: 10 }] })
        .expect(201);
      const venta = body.datos;
      const factura = await facturar(venta.id);
      const notas = [];
      for (let i = 0; i < 3; i++) notas.push((await emitir(devolucion(venta, 1)).expect(201)).body.datos);
      for (const campo of ['importeTotal', 'importeNeto', 'importeIva'] as const) {
        const suma = notas.reduce((total, nota) => total + Math.round(nota[campo] * 100), 0);
        expect(suma).toBe(Math.round(factura[campo] * 100));
      }
      expect((await detalle(venta.id)).estado).toBe('DEVOLUCION_TOTAL');
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
      expect((await emitir(devolucion(venta, 1)).expect(409)).body.code).toBe('COMPROBANTE_SIN_SALDO');
    });

    it('RNS-DEV-03: no acredita más unidades que las vendidas', async () => {
      const { venta } = await ventaFacturada();
      await emitir(devolucion(venta, 3)).expect(201);
      const { body } = await emitir(devolucion(venta, 2)).expect(409);
      expect(body).toMatchObject({
        code: 'COMPROBANTE_NOTA_CANTIDAD_INVALIDA',
        campos: { 'lineas.0.cantidad': 'COMPROBANTE_NOTA_CANTIDAD_INVALIDA' },
      });
      expect(await acreditacion(venta.id)).toMatchObject({
        motivo: null,
        saldo: 9000,
        lineas: [
          { cantidad: 4, devueltas: 3, importe: 18000, importeAcreditado: 13500 },
          { cantidad: 1, devueltas: 0, importe: 4500, importeAcreditado: 0 },
        ],
        formasReintegro: ['DINERO_EFECTIVO', 'TRANSFERENCIA_BANCARIA'],
        reintegrable: null,
      });
    });

    it('acredita también el envío, una sola vez', async () => {
      await cambiarCanal(contexto, NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const { venta } = await ventaFacturada({ canal: 'REDES_SOCIALES', totalEnvio: 1500, entrega: ENTREGA });
      expect((await acreditacion(venta.id)).envio).toEqual({ importe: 1500, acreditado: 0, alicuotaIva: 21 });
      const { body } = await emitir(devolucion(venta, 1, { acreditaEnvio: true })).expect(201);
      expect(body.datos.importeTotal).toBe(6000);
      const repetida = await emitir(devolucion(venta, 1, { acreditaEnvio: true })).expect(409);
      expect(repetida.body.code).toBe('COMPROBANTE_NOTA_ENVIO_NO_CORRESPONDE');

      const texto = await pdfDe(body.datos.id);
      expect(texto).toContain('Envío');
      expect(texto).toContain('Cambio de opinión');
    });

    it('con precios sin IVA, acredita el importe con el IVA que pagó el cliente', async () => {
      await cambiarFiscales(contexto, { preciosIncluyenIva: false });
      const { venta, factura } = await ventaFacturada();
      expect(factura.importeTotal).toBe(27225);
      const { body } = await emitir(devolucion(venta, 1)).expect(201);
      expect(body.datos).toMatchObject({ importeTotal: 5445, importeNeto: 4500, importeIva: 945 });
    });

    it('la factura A lleva una nota A con el IVA discriminado', async () => {
      const receptor = { cuit: '20123456786', razonSocial: 'Juan Pérez', condicionIva: 'RESPONSABLE_INSCRIPTO', domicilio: 'San Martín 1240, Rafaela' };
      const { venta } = await ventaFacturada({ receptor });
      const { body } = await emitir(devolucion(venta, 2, { motivo: 'OTRO', detalle: 'Cambio por otra medida.' })).expect(201);
      expect(body.datos.letra).toBe('A');
      const texto = await pdfDe(body.datos.id);
      expect(texto).toContain('Cambio por otra medida.');
      expect(texto).toContain('7.438,02');
      expect(texto).toContain('1.561,98');
    });

    it('valida la carga', async () => {
      const { venta } = await ventaFacturada();
      const excedida = await emitir(
        devolucion(venta, 1, { lineas: [{ lineaVentaId: venta.lineas[0].id, cantidad: 1, cantidadAlStock: 2 }] }),
      ).expect(400);
      expect(excedida.body.campos).toEqual({ 'lineas.0.cantidadAlStock': 'FUERA_DE_RANGO' });
      const sinDetalle = await emitir(devolucion(venta, 1, { motivo: 'OTRO' })).expect(400);
      expect(sinDetalle.body.campos).toEqual({ detalle: 'REQUERIDO' });
      const sinForma = await emitir(devolucion(venta, 1, { formaReintegro: null })).expect(409);
      expect(sinForma.body.campos).toEqual({ formaReintegro: 'COMPROBANTE_REINTEGRO_REQUERIDO' });
      const conTarjeta = await emitir(devolucion(venta, 1, { formaReintegro: 'REINTEGRO_PROCESADOR' })).expect(409);
      expect(conTarjeta.body.code).toBe('COMPROBANTE_REINTEGRO_NO_ADMITIDO');
      expect((await detalle(venta.id)).estado).toBe('ENTREGADA');
    });
  });

  describe('Descuento o ajuste', () => {
    it('acredita un importe sin modificar el stock ni el estado de la venta', async () => {
      const { venta } = await ventaFacturada();
      const { body } = await emitir(ajuste(venta.id, 1210)).expect(201);
      expect(body.datos).toMatchObject({ importeTotal: 1210, importeNeto: 1000, importeIva: 210 });
      const datos = await detalle(venta.id);
      expect(datos.estado).toBe('ENTREGADA');
      expect(datos.edicion).toMatchObject({ editable: false });
      expect(await devoluciones()).toEqual([]);
      expect(await pdfDe(body.datos.id)).toContain('Descuento. Copa con una marca en la base.');

      const excedido = await emitir(ajuste(venta.id, 21290.01)).expect(409);
      expect(excedido.body.campos).toEqual({ importe: 'COMPROBANTE_NOTA_EXCEDE_ORIGINAL' });
    });

    it('la devolución posterior a un ajuste no supera el saldo de la factura', async () => {
      const { body: registrada } = await e.registrar().expect(201);
      const venta = registrada.datos;
      await facturar(venta.id);
      await emitir(ajuste(venta.id, 1000)).expect(201);
      const { body } = await emitir(devolucion(venta, 2)).expect(201);
      expect(body.datos.importeTotal).toBe(8000);
      expect((await detalle(venta.id)).estado).toBe('DEVOLUCION_TOTAL');
      expect(await pdfDe(body.datos.id)).toContain('Importe acreditado por notas de crédito anteriores');
    });

    it('la cancelación posterior emite la nota por el saldo y reintegra solo lo que resta', async () => {
      const reintegrar = vi.spyOn(pagosService, 'reintegrar');
      const { body: pendiente } = await e.registrar({ medioPago: 'DEBITO' }).expect(201);
      const ventaId = pendiente.datos.id;
      await con(request(contexto.app).post(`/api/ventas/${ventaId}/confirmar-cobro`)).expect(200);
      await facturar(ventaId);
      await emitir(ajuste(ventaId, 1000)).expect(201);
      const { body } = await con(request(contexto.app).post(`/api/ventas/${ventaId}/cancelar`)).expect(200);
      expect(body.datos.comprobantes.at(-1)).toMatchObject({ importeTotal: 8000, notaCredito: null });
      expect(reintegrar).toHaveBeenCalledExactlyOnceWith(expect.any(String), 800_000);
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
    });
  });

  describe('Comprobante que acredita', () => {
    it('una venta registrada sin factura acredita su ticket, y después no se factura ni se edita', async () => {
      const { body: registrada } = await e.registrar().expect(201);
      const venta = registrada.datos;
      const { body } = await emitir(devolucion(venta, 1)).expect(201);
      expect(body.datos).toMatchObject({
        letra: 'NO_APLICA',
        tipoAutorizacion: null,
        importeTotal: 4500,
        comprobanteOriginalId: venta.comprobantes[0].id,
      });
      const { body: otra } = await e.registrar().expect(201);
      await emitir(ajuste(otra.datos.id, 500)).expect(201);
      const factura = await con(request(contexto.app).post(`${RUTA}/facturar`)).send({ ventaId: otra.datos.id }).expect(409);
      expect(factura.body.code).toBe('COMPROBANTE_VENTA_CON_NOTAS');
      expect((await detalle(otra.datos.id)).edicion).toEqual({ editable: false, motivo: 'CON_NOTA_DE_CREDITO', hasta: null });
    });

    it('no acredita una venta que debe facturarse, una factura sin autorizar ni una venta cancelada', async () => {
      const { body: pendiente } = await e.registrar({ estadoFacturacion: 'PENDIENTE_FACTURACION' }).expect(201);
      expect((await emitir(devolucion(pendiente.datos, 1)).expect(409)).body.code).toBe('COMPROBANTE_NOTA_SIN_FACTURA');

      vi.spyOn(arcaSimulado, 'autorizar').mockRejectedValue(new Error('Sin respuesta'));
      await facturar(pendiente.datos.id);
      expect((await emitir(devolucion(pendiente.datos, 1)).expect(409)).body.code).toBe('COMPROBANTE_NOTA_FACTURA_PENDIENTE');
      expect((await acreditacion(pendiente.datos.id)).motivo).toBe('FACTURA_PENDIENTE');

      const { body: cancelada } = await e.registrar().expect(201);
      await con(request(contexto.app).post(`/api/ventas/${cancelada.datos.id}/cancelar`)).expect(200);
      expect((await emitir(devolucion(cancelada.datos, 1)).expect(409)).body.code).toBe('COMPROBANTE_NOTA_VENTA_NO_ADMITE');
    });

    it('requiere el permiso de cancelar ventas', async () => {
      const { venta } = await ventaFacturada();
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar', 'ventas:leer'] });
      const cookie = await iniciarSesion(contexto.app, 'vendedora');
      await request(contexto.app).post(`${RUTA}/nota-credito`).set('Cookie', cookie).send(devolucion(venta, 1)).expect(403);
      await request(contexto.app).get(`${RUTA}/nota-credito/venta/${venta.id}`).set('Cookie', cookie).expect(403);
    });
  });

  describe('Autorización de ARCA', () => {
    it('si ARCA la rechaza, no cambia el stock, la venta ni el reintegro', async () => {
      const { venta } = await ventaFacturada();
      vi.spyOn(arcaService, 'autorizar').mockResolvedValue({ aprobado: false, motivo: 'Fecha inválida.' });
      const { body } = await emitir(devolucion(venta, 2)).expect(409);
      expect(body).toMatchObject({ code: 'COMPROBANTE_AUTORIZACION_RECHAZADA', detalle: 'Fecha inválida.' });
      expect(await e.disponible(e.variantes[0]!)).toBe(6);
      expect((await detalle(venta.id)).estado).toBe('ENTREGADA');
      expect(await contexto.orm.em.fork().count(NotaCredito, {})).toBe(0);
    });

    it('si ARCA no responde, la nota queda pendiente y su anulación deja sin efecto la devolución', async () => {
      const { venta } = await ventaFacturada();
      const arca = vi.spyOn(arcaService, 'autorizar').mockRejectedValue(new ArcaNoDisponible('Sin respuesta.'));
      const { body } = await emitir(devolucion(venta, 2)).expect(201);
      expect(body.datos.tipoAutorizacion).toBe('SIN_AUTORIZACION');
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
      arca.mockRestore();

      await con(request(contexto.app).delete(`${RUTA}/${body.datos.id}`)).expect(200);
      expect(await e.disponible(e.variantes[0]!)).toBe(6);
      const datos = await detalle(venta.id);
      expect(datos.estado).toBe('ENTREGADA');
      expect(datos.lineas[0]).toMatchObject({ estado: 'VIGENTE', cantidadDevuelta: 0 });
      expect(datos.comprobantes).toHaveLength(2);
      expect((await acreditacion(venta.id)).saldo).toBe(22500);
    });

    it('presenta a ARCA las alícuotas de las líneas que acredita', async () => {
      const { venta } = await ventaFacturada();
      await contexto.orm.em.fork().execute('update linea_venta set alicuota_iva = 10.5 where id = ?', [venta.lineas[1].id]);
      const arca = vi.spyOn(arcaService, 'autorizar');
      await emitir(
        devolucion(venta, 1, {
          lineas: venta.lineas.map((l: { id: number }) => ({ lineaVentaId: l.id, cantidad: 1, cantidadAlStock: 1 })),
        }),
      ).expect(201);
      expect(arca.mock.calls[0]![0]).toMatchObject({
        importeTotal: 900_000,
        alicuotas: [
          { alicuota: 10.5, base: 407_240, iva: 42_760 },
          { alicuota: 21, base: 371_901, iva: 78_099 },
        ],
      });
    });
  });

  describe('Reintegro por el procesador de pagos', () => {
    const ventaConTarjeta = async () => {
      const { body } = await e.registrar({ medioPago: 'CREDITO' }).expect(201);
      await con(request(contexto.app).post(`/api/ventas/${body.datos.id}/confirmar-cobro`)).expect(200);
      await facturar(body.datos.id);
      return body.datos;
    };

    it('RNS-DEV-04: reintegra el importe de la nota a la tarjeta', async () => {
      const venta = await ventaConTarjeta();
      const { referenciaPagoExterna } = await contexto.orm.em.fork().findOneOrFail(Cuota, { venta: venta.id });
      const reintegrar = vi.spyOn(pagosService, 'reintegrar');
      expect((await acreditacion(venta.id)).formasReintegro[0]).toBe('REINTEGRO_PROCESADOR');
      await emitir(devolucion(venta, 1, { formaReintegro: 'REINTEGRO_PROCESADOR' })).expect(201);
      expect(reintegrar).toHaveBeenCalledExactlyOnceWith(referenciaPagoExterna, 450_000);
      expect(await acreditacion(venta.id)).toMatchObject({ reintegrable: 4500 });
      const nota = await contexto.orm.em.fork().findOneOrFail(NotaCredito, { comprobante: { venta: venta.id } });
      expect(nota.referenciaReintegro).toMatch(/^SIM-R-/);
    });

    it('si el procesador no reintegra, la nota se emite y el reintegro queda pendiente hasta resolverlo', async () => {
      const venta = await ventaConTarjeta();
      const reintegrar = vi.spyOn(pagosService, 'reintegrar').mockResolvedValue(null);
      const { body } = await emitir(devolucion(venta, 1, { formaReintegro: 'REINTEGRO_PROCESADOR' })).expect(201);
      const reintegro = (formaReintegro: string) =>
        con(request(contexto.app).post(`${RUTA}/${body.datos.id}/reintegrar`)).send({ formaReintegro });
      expect((await detalle(venta.id)).comprobantes.at(-1).notaCredito).toMatchObject({
        reintegroPendiente: true,
        fechaReintegro: null,
      });
      expect((await reintegro('REINTEGRO_PROCESADOR').expect(409)).body.code).toBe('COMPROBANTE_REINTEGRO_RECHAZADO');
      await reintegro('DINERO_EFECTIVO').expect(200);
      expect(reintegrar).toHaveBeenCalledTimes(2);
      expect((await detalle(venta.id)).comprobantes.at(-1).notaCredito).toMatchObject({
        reintegroPendiente: false,
        formaReintegro: 'DINERO_EFECTIVO',
      });
      expect((await reintegro('DINERO_EFECTIVO').expect(409)).body.code).toBe('COMPROBANTE_SIN_REINTEGRO_PENDIENTE');
    });

    it('la venta con un reintegro pendiente no se cancela', async () => {
      const venta = await ventaConTarjeta();
      vi.spyOn(pagosService, 'reintegrar').mockResolvedValue(null);
      await emitir(ajuste(venta.id, 500, { formaReintegro: 'REINTEGRO_PROCESADOR' })).expect(201);
      const { body } = await con(request(contexto.app).post(`/api/ventas/${venta.id}/cancelar`)).expect(409);
      expect(body.code).toBe('VENTA_REINTEGRO_PENDIENTE');
    });
  });

  describe('Venta mayorista', () => {
    /** Venta mayorista de $18.000 en dos cuotas de $9.000: la primera cobrada y la segunda sin cobrar. */
    const ventaMayorista = async () => {
      const fork = contexto.orm.em.fork();
      const direccion = {
        calle: 'San Martín',
        numero: '1',
        codigoPostal: '3000',
        localidad: 'Santa Fe',
        provincia: 'SANTA_FE',
      };
      const cliente = fork.create(ClienteMayorista, {
        razonSocial: 'Bazar Paraná S.R.L.',
        cuit: '20123456786',
        condicionIva: CondicionIva.RESPONSABLE_INSCRIPTO,
        direccionFiscal: { ...direccion },
        direccionEntrega: { ...direccion },
        emailFacturacion: 'compras@parana.test',
        telefono: '343 400-0000',
        limiteCredito: 5_000_000,
        plazoPagoDefault: 30,
      } as never);
      await fork.flush();
      const { body } = await con(request(contexto.app).post('/api/ventas/mayoristas'))
        .send({
          clienteMayoristaId: cliente.id,
          medioPago: 'TRANSFERENCIA',
          lineas: [{ varianteId: e.variantes[0], cantidad: 4 }],
          cuotas: [
            { importe: 9000, fechaVencimiento: '2099-01-10', pagada: true },
            { importe: 9000, fechaVencimiento: '2099-02-10' },
          ],
        })
        .expect(201);
      await facturar(body.datos.id);
      return { venta: body.datos, clienteId: cliente.id };
    };
    const deuda = async (clienteId: number) =>
      (await con(request(contexto.app).get(`/api/ventas/mayoristas/${clienteId}/cuenta-corriente`)).expect(200)).body.datos.deuda;

    it('RNS-CLI-07: descuenta primero las cuotas sin cobrar y devuelve al cliente lo que excede', async () => {
      const { venta, clienteId } = await ventaMayorista();
      expect((await acreditacion(venta.id)).cuotasPendientes).toEqual([
        { numeroCuota: 2, fechaVencimiento: '2099-02-10', saldo: 9000 },
      ]);
      await emitir(devolucion(venta, 1, { formaReintegro: null })).expect(201);
      expect(await deuda(clienteId)).toBe(4500);
      const { cuotas } = await detalle(venta.id);
      expect(cuotas[1]).toMatchObject({ importe: 9000, importeCobrado: 0, importeAcreditado: 4500, saldo: 4500, fechaPago: null });

      // Dos unidades más: $4.500 saldan la cuota y $4.500 se devuelven
      expect((await emitir(devolucion(venta, 2, { formaReintegro: null })).expect(409)).body.code).toBe(
        'COMPROBANTE_REINTEGRO_REQUERIDO',
      );
      await emitir(devolucion(venta, 2, { formaReintegro: 'TRANSFERENCIA_BANCARIA' })).expect(201);
      expect(await deuda(clienteId)).toBe(0);
      const datos = await detalle(venta.id);
      expect(datos.cuotas[1]).toMatchObject({ importeCobrado: 0, importeAcreditado: 9000, saldo: 0 });
      expect(datos).toMatchObject({ cobrado: 9000, reintegrado: 4500, diferenciaDeCobro: 0 });
    });

    it('la anulación de la nota pendiente restituye la cuota', async () => {
      const { venta, clienteId } = await ventaMayorista();
      const arca = vi.spyOn(arcaService, 'autorizar').mockRejectedValue(new ArcaNoDisponible('Sin respuesta.'));
      const { body } = await emitir(devolucion(venta, 2, { formaReintegro: null })).expect(201);
      expect(await deuda(clienteId)).toBe(0);
      arca.mockRestore();
      await con(request(contexto.app).delete(`${RUTA}/${body.datos.id}`)).expect(200);
      expect(await deuda(clienteId)).toBe(9000);
      expect((await detalle(venta.id)).cuotas[1]).toMatchObject({ importeAcreditado: 0, saldo: 9000, fechaPago: null });
      expect(await contexto.orm.em.fork().count(Comprobante, { venta: venta.id })).toBe(2);
    });
  });
});
