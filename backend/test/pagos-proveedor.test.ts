import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { PagoProveedor } from '../src/modules/compromisos-pago/pago-proveedor.entity';
import { configuracionVencimientosService } from '../src/modules/configuracion-vencimientos/configuracion-vencimientos.service';
import { MetodoPagoProveedor } from '../src/modules/proveedores/proveedor.entity';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { circuito, nota, type Circuito } from './apoyo/comprobantes-proveedor';
import { prepararCompras, type Compras, type VarianteDePrueba } from './apoyo/compras';
import { usarContextoDePrueba } from './apoyo/contexto';

const RUTA = '/api/compromisos-pago';

/** Transferencia completa, sin saldo a favor. */
const transferencia = (cambios: object = {}) => ({
  montoSaldoAFavor: 0,
  metodoPago: MetodoPagoProveedor.TRANSFERENCIA,
  numeroComprobante: 'TR-889',
  numeroCuentaBancaria: '0720000720000001234567',
  ...cambios,
});

describe('Pagos a proveedores', () => {
  const contexto = usarContextoDePrueba();
  const hoy = diaEnArgentina();
  let compras: Compras;
  let gerente: string[];
  let c: Circuito;
  let servicio: VarianteDePrueba;

  beforeEach(async () => {
    compras = await prepararCompras(contexto);
    gerente = await compras.sesion('gerente', ['compras:gestionar', 'recepciones:registrar', 'compras:registrar-sin-orden']);
    c = circuito(contexto, compras, gerente);
    await compras.cambiarProveedor({ tasaInteresMoraAnual: 36, metodosPago: 'TRANSFERENCIA,CHEQUE' });
    [servicio] = (await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' })) as [VarianteDePrueba];
  });

  const consultar = (ruta: string, query: object = {}, cookie = gerente) =>
    request(contexto.app).get(ruta).set('Cookie', cookie).query(query);
  const pagar = (id: number, body: object, cookie = gerente) =>
    request(contexto.app).post(`${RUTA}/${id}/pago`).set('Cookie', cookie).send(body);
  const reclamar = (id: number) =>
    request(contexto.app).post(`${RUTA}/${id}/reclamo`).set('Cookie', gerente).send({ motivo: 'Diferencia.' }).expect(200);
  const cuentaCorriente = async () =>
    (await consultar(`/api/proveedores/${compras.proveedorId}/cuenta-corriente`).expect(200)).body.datos;

  /** Compromiso único de una factura de servicios, emitida hace esos días y al contado. */
  const compromisoDe = async (importe: number, hace = 0) => {
    const original = await c.facturarServicio(servicio, importe, { fechaEmision: sumarDias(hoy, -hace) });
    return { original, id: original.compromisos[0].id as number };
  };
  /** Genera saldo a favor con una nota de crédito por importe. */
  const acreditarImporte = async (original: { id: number; lineas: { id: number }[] }, importe: number) =>
    (
      await c
        .registrarNota(
          nota(original.id, [{ lineaFacturaId: original.lineas[0]!.id, cantidad: 0, importe }], {
            importeIva: 0,
            importeTotal: importe,
          }),
        )
        .expect(201)
    ).body.datos;

  describe('POST /api/compromisos-pago/:id/pago', () => {
    it('RNS-CPG-07: en término y con dinero, sin interés', async () => {
      const { id } = await compromisoDe(10_000);
      const { body } = await pagar(id, transferencia({ observaciones: ' Pago de diciembre. ' })).expect(200);
      expect(body.datos).toMatchObject({
        estado: 'PAGADO',
        montoPendiente: 0,
        interesMora: 0,
        vencido: false,
        porVencer: false,
        pago: {
          fechaPago: hoy,
          montoPagado: 10_000,
          montoSaldoAFavor: 0,
          montoInteresMora: 0,
          metodoPago: 'TRANSFERENCIA',
          numeroComprobante: 'TR-889',
          numeroCuentaBancaria: '0720000720000001234567',
          observaciones: 'Pago de diciembre.',
          registrador: 'gerente',
        },
      });
      expect(body.datos.historial.map(({ hecho }: { hecho: string }) => hecho)).toEqual(['GENERADO', 'PAGADO']);
    });

    it('RNS-CPG-05: atrasado, suma el interés hasta la fecha del pago', async () => {
      const { id } = await compromisoDe(10_000, 20);
      const mora = await consultar(`${RUTA}/${id}/mora`, { fecha: sumarDias(hoy, -10) }).expect(200);
      expect(mora.body.datos).toEqual({
        fecha: sumarDias(hoy, -10),
        diasAtraso: 10,
        interesMora: 98.63,
        total: 10_098.63,
      });
      const { body } = await pagar(id, transferencia({ fechaPago: sumarDias(hoy, -10) })).expect(200);
      expect(body.datos).toMatchObject({
        interesMora: 98.63,
        diasAtraso: 0,
        pago: { montoPagado: 10_098.63, montoInteresMora: 98.63 },
      });
      await consultar(`${RUTA}/${id}/mora`).expect(409);
    });

    it('todo con saldo a favor no guarda método, comprobante ni cuenta', async () => {
      const { original } = await compromisoDe(10_000);
      await acreditarImporte(original, 4000);
      const { id } = await compromisoDe(3000);
      const { body } = await pagar(id, transferencia({ montoSaldoAFavor: 3000 })).expect(200);
      expect(body.datos).toMatchObject({
        saldoAFavor: 1000,
        pago: {
          montoPagado: 0,
          montoSaldoAFavor: 3000,
          metodoPago: null,
          numeroComprobante: null,
          numeroCuentaBancaria: null,
        },
      });
    });

    it('combina saldo a favor y dinero, y el saldo usado no vuelve a estar disponible', async () => {
      const { original } = await compromisoDe(10_000);
      await acreditarImporte(original, 4000);
      const { id } = await compromisoDe(6000);
      const otro = await compromisoDe(6000);
      const { body } = await pagar(id, {
        montoSaldoAFavor: 3500,
        metodoPago: 'CHEQUE',
        numeroComprobante: 'CH-12',
        numeroCuentaBancaria: '123',
      }).expect(200);
      // La cuenta bancaria solo se guarda en las transferencias
      expect(body.datos.pago).toMatchObject({ montoPagado: 2500, montoSaldoAFavor: 3500, numeroCuentaBancaria: null });
      const insuficiente = await pagar(otro.id, transferencia({ montoSaldoAFavor: 500.01 })).expect(409);
      expect(insuficiente.body.campos).toEqual({ montoSaldoAFavor: 'COMPROMISO_PAGO_SALDO_INSUFICIENTE' });
      await pagar(otro.id, transferencia({ montoSaldoAFavor: 500 })).expect(200);
    });

    it('el saldo a favor aplicado no supera lo que se paga', async () => {
      const { original } = await compromisoDe(10_000);
      await acreditarImporte(original, 4000);
      const { id } = await compromisoDe(1000);
      const { body } = await pagar(id, transferencia({ montoSaldoAFavor: 1000.01 })).expect(409);
      expect(body.campos).toEqual({ montoSaldoAFavor: 'COMPROMISO_PAGO_SALDO_EXCEDIDO' });
    });

    it('con dinero exige el método que acepta el proveedor, el comprobante y la cuenta de la transferencia', async () => {
      const { id } = await compromisoDe(100);
      const vacio = await pagar(id, { montoSaldoAFavor: 0 }).expect(400);
      expect(vacio.body.campos).toEqual({ metodoPago: 'REQUERIDO', numeroComprobante: 'REQUERIDO' });
      const sinCuenta = await pagar(id, transferencia({ numeroCuentaBancaria: '  ' })).expect(400);
      expect(sinCuenta.body.campos).toEqual({ numeroCuentaBancaria: 'REQUERIDO' });
      const efectivo = await pagar(id, { montoSaldoAFavor: 0, metodoPago: 'EFECTIVO', numeroComprobante: 'R-1' }).expect(409);
      expect(efectivo.body.campos).toEqual({ metodoPago: 'COMPROMISO_PAGO_METODO_NO_ACEPTADO' });
    });

    it('la fecha no es futura ni anterior a la emisión de la factura', async () => {
      const { id } = await compromisoDe(100, 5);
      const futura = await pagar(id, transferencia({ fechaPago: sumarDias(hoy, 1) })).expect(409);
      expect(futura.body.campos).toEqual({ fechaPago: 'COMPROMISO_PAGO_FECHA_FUTURA' });
      const anterior = await pagar(id, transferencia({ fechaPago: sumarDias(hoy, -6) })).expect(409);
      expect(anterior.body.campos).toEqual({ fechaPago: 'COMPROMISO_PAGO_FECHA_ANTERIOR' });
    });

    it('RNS-CPG-02 y RNS-CPG-06: se paga una sola vez y no durante un reclamo', async () => {
      const { id } = await compromisoDe(100);
      await reclamar(id);
      expect((await pagar(id, transferencia()).expect(409)).body.code).toBe('COMPROMISO_PAGO_EN_RECLAMO');
      await request(contexto.app).post(`${RUTA}/${id}/reclamo/resolver`).set('Cookie', gerente).expect(200);
      const respuestas = await Promise.all([pagar(id, transferencia()), pagar(id, transferencia())]);
      expect(respuestas.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(await contexto.orm.em.fork().count(PagoProveedor, {})).toBe(1);
    });

    it('se registra con el proveedor inactivo y exige compras:gestionar', async () => {
      const { id } = await compromisoDe(100);
      const deposito = await compras.sesion('deposito', ['recepciones:registrar', 'proveedores:gestionar']);
      await pagar(id, transferencia(), deposito).expect(403);
      await compras.cambiarProveedor({ activo: false });
      await pagar(id, transferencia()).expect(200);
    });
  });

  describe('Anulación después de un pago', () => {
    it('una factura con un compromiso pagado no se anula', async () => {
      const { original, id } = await compromisoDe(100);
      await pagar(id, transferencia()).expect(200);
      expect(await c.obtener(original.id)).toMatchObject({ anulable: false, impedimentoAnulacion: 'CON_PAGOS' });
      expect((await c.anular(original.id).expect(409)).body.code).toBe('COMPROBANTE_PROVEEDOR_CON_PAGOS');
    });

    it('una nota de crédito no se anula si su saldo ya se usó', async () => {
      const { original } = await compromisoDe(10_000);
      const credito = await acreditarImporte(original, 1000);
      const { id } = await compromisoDe(400);
      await pagar(id, transferencia({ montoSaldoAFavor: 400 })).expect(200);
      expect(await c.obtener(credito.id)).toMatchObject({ anulable: false, impedimentoAnulacion: 'SALDO_UTILIZADO' });
      expect((await c.anular(credito.id).expect(409)).body.code).toBe('COMPROBANTE_PROVEEDOR_SALDO_UTILIZADO');
      // Otra nota repone el saldo disponible
      await acreditarImporte(original, 500);
      await c.anular(credito.id).expect(200);
    });
  });

  describe('GET /api/proveedores/:id/cuenta-corriente', () => {
    it('RNS-CCP-01: informa los saldos, las cuotas por factura y los movimientos', async () => {
      const vencida = await compromisoDe(10_000, 10);
      const pagada = await compromisoDe(2000, 2);
      const credito = await acreditarImporte(vencida.original, 1500);
      await pagar(pagada.id, transferencia({ montoSaldoAFavor: 500 })).expect(200);
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const pendiente = await c.facturarLinea(orden, 10);
      const anulada = await compromisoDe(700);
      await c.anular(anulada.original.id).expect(200);

      const cuenta = await cuentaCorriente();
      expect(cuenta).toMatchObject({
        proveedor: 'Cristalería Rigolleau S.A.',
        saldoAFavor: 1000,
        saldoDeudor: 9000,
        interesAcumuladoMora: 98.63,
        antiguedadDeudaDias: 10,
        cantidadComprobantesVencidos: 1,
      });
      expect(
        cuenta.facturas.map((f: Record<string, unknown> & { compromisos: unknown[] }) => [
          f['id'],
          f['estado'],
          f['montoPendiente'],
          f.compromisos.length,
        ]),
      ).toEqual([
        // Sin imputar figura con su estado y no suma deuda
        [pendiente.id, 'PENDIENTE', 0, 0],
        [pagada.original.id, 'IMPUTADO', 0, 1],
        [vencida.original.id, 'IMPUTADO', 10_000, 1],
      ]);
      expect(
        cuenta.movimientos.map((m: Record<string, unknown>) => [m['tipo'], m['importe'], m['montoSaldoAFavor']]),
      ).toEqual([
        // $2.000 más dos días de mora, menos el saldo a favor
        ['PAGO', 1503.95, 500],
        ['FACTURA', 1210, null],
        ['NOTA_CREDITO', 1500, null],
        ['FACTURA', 2000, null],
        ['FACTURA', 10_000, null],
      ]);
      expect(cuenta.movimientos[0]).toMatchObject({
        descripcion: `${pagada.original.denominacion} · 1/1`,
        compromisoId: pagada.id,
        comprobante: null,
      });
      expect(cuenta.movimientos[2]).toMatchObject({ comprobante: { id: credito.id }, fecha: hoy });
    });

    it('sin movimientos, los saldos son 0; con más saldo a favor que deuda, el deudor es negativo', async () => {
      expect(await cuentaCorriente()).toMatchObject({
        saldoDeudor: 0,
        saldoAFavor: 0,
        interesAcumuladoMora: 0,
        antiguedadDeudaDias: 0,
        facturas: [],
        movimientos: [],
      });
      const { original, id } = await compromisoDe(1000);
      await pagar(id, transferencia()).expect(200);
      await acreditarImporte(original, 300);
      expect(await cuentaCorriente()).toMatchObject({ saldoDeudor: -300, saldoAFavor: 300 });
    });

    it('exige compras:gestionar y un proveedor existente', async () => {
      const otra = await compras.sesion('proveedores', ['proveedores:gestionar']);
      await consultar(`/api/proveedores/${compras.proveedorId}/cuenta-corriente`, {}, otra).expect(403);
      await consultar('/api/proveedores/999999/cuenta-corriente').expect(404);
    });
  });

  describe('Vencimientos (CUU6.2)', () => {
    const configurar = async (dias: number) => {
      await contexto.enContexto(async () => {
        await configuracionVencimientosService.asegurarRegistro();
        await configuracionVencimientosService.actualizar({ diasAnticipacionVencimientos: dias });
      });
    };
    const agenda = async (query: object = {}) => (await consultar(`${RUTA}/vencimientos`, query).expect(200)).body.datos;
    const contador = async () => (await consultar(`${RUTA}/vencimientos/contador`).expect(200)).body.datos;

    it('agrupa los vencidos y los por vencer por día, con el total de cada uno', async () => {
      const treintaDias = await compras.crearCondicion('30 días', {
        cantidadCuotas: 1,
        diasPrimeraCuota: 30,
        diasEntreCuotas: 0,
      });
      const emitir = (importe: number, hace: number) =>
        c.facturarServicio(servicio, importe, { condicionPagoId: treintaDias, fechaEmision: sumarDias(hoy, -hace) });
      await emitir(10_000, 40);
      await emitir(500, 23);
      await emitir(700, 23);
      await emitir(900, 22);
      const pagada = await emitir(300, 35);
      await pagar(pagada.compromisos[0].id, transferencia()).expect(200);

      const { diasAnticipacion, dias } = await agenda();
      expect(diasAnticipacion).toBe(7);
      expect(dias).toEqual([
        {
          fecha: sumarDias(hoy, -10),
          vencido: true,
          montoPendiente: 10_000,
          interesMora: 98.63,
          compromisos: [expect.objectContaining({ vencido: true })],
        },
        {
          fecha: sumarDias(hoy, 7),
          vencido: false,
          montoPendiente: 1200,
          interesMora: 0,
          compromisos: [expect.objectContaining({ montoTotal: 500 }), expect.objectContaining({ montoTotal: 700 })],
        },
      ]);
      expect(await contador()).toEqual({ vencidos: 1, porVencer: 2 });
      expect((await agenda({ proveedorId: compras.otroProveedorId })).dias).toEqual([]);

      // El parámetro cambia qué está por vencer
      await configurar(8);
      expect(await contador()).toEqual({ vencidos: 1, porVencer: 3 });
      await configurar(0);
      expect(await contador()).toEqual({ vencidos: 1, porVencer: 0 });
    });

    it('un compromiso en reclamo también figura, y la agenda exige compras:gestionar', async () => {
      const { id } = await compromisoDe(100, 3);
      await reclamar(id);
      expect(await contador()).toEqual({ vencidos: 1, porVencer: 0 });
      const deposito = await compras.sesion('deposito', ['recepciones:registrar']);
      await consultar(`${RUTA}/vencimientos`, {}, deposito).expect(403);
      await consultar(`${RUTA}/vencimientos/contador`, {}, deposito).expect(403);
    });
  });
});
