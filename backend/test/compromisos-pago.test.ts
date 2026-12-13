import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { circuito, type Circuito } from './apoyo/comprobantes-proveedor';
import { prepararCompras, type Compras, type VarianteDePrueba } from './apoyo/compras';
import { usarContextoDePrueba } from './apoyo/contexto';

const RUTA = '/api/compromisos-pago';

describe('Compromisos de pago', () => {
  const contexto = usarContextoDePrueba();
  const hoy = diaEnArgentina();
  let compras: Compras;
  let gerente: string[];
  let c: Circuito;
  let servicio: VarianteDePrueba;
  let tresCuotas: number;

  beforeEach(async () => {
    compras = await prepararCompras(contexto);
    gerente = await compras.sesion('gerente', [
      'compras:gestionar',
      'recepciones:registrar',
      'compras:registrar-sin-orden',
    ]);
    c = circuito(contexto, compras, gerente);
    await compras.cambiarProveedor({ tasaInteresMoraAnual: 36 });
    [servicio] = (await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' })) as [VarianteDePrueba];
    tresCuotas = await compras.crearCondicion('3 cuotas', { cantidadCuotas: 3, diasPrimeraCuota: 30, diasEntreCuotas: 30 });
  });

  const consultar = (ruta = '', query: object = {}, cookie = gerente) =>
    request(contexto.app).get(`${RUTA}${ruta}`).set('Cookie', cookie).query(query);
  const publicar = (ruta: string, body?: object, cookie = gerente) =>
    request(contexto.app).post(`${RUTA}${ruta}`).set('Cookie', cookie).send(body);
  const obtener = async (id: number) => (await consultar(`/${id}`).expect(200)).body.datos;

  describe('Generación', () => {
    it('RNS-CPG-01: una factura genera un compromiso por cuota al quedar IMPUTADA, y no antes', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]], compras.proveedorId, { condicionPagoId: tresCuotas });
      const original = await c.facturarLinea(orden, 10, { puntoVenta: 1, numero: 1234 });
      expect(original).toMatchObject({ estado: 'PENDIENTE', compromisos: [] });
      await c.recibir([], [[orden.lineas[0]!]], { facturaIds: [original.id] });

      const { estado, compromisos } = await c.obtener(original.id);
      expect(estado).toBe('IMPUTADO');
      // $1.210 en tres cuotas
      expect(compromisos).toEqual([
        expect.objectContaining({
          identificador: 'FA-A 0001-00001234 · 1/3',
          facturaId: original.id,
          proveedor: 'Cristalería Rigolleau S.A.',
          montoTotal: 403.33,
          montoPendiente: 403.33,
          interesMora: 0,
          fechaVencimiento: sumarDias(hoy, 30),
          estado: 'PENDIENTE',
          vencido: false,
          porVencer: false,
          diasAtraso: 0,
        }),
        expect.objectContaining({ numeroCuota: 2, montoTotal: 403.33, fechaVencimiento: sumarDias(hoy, 60) }),
        expect.objectContaining({ numeroCuota: 3, montoTotal: 403.34, fechaVencimiento: sumarDias(hoy, 90) }),
      ]);
    });

    it('el vencimiento se cuenta desde la emisión de la factura y copia su tasa', async () => {
      const emision = sumarDias(hoy, -5);
      const original = await c.facturarServicio(servicio, 900, { condicionPagoId: tresCuotas, fechaEmision: emision });
      // Un cambio posterior del proveedor no alcanza a los compromisos existentes
      await compras.cambiarProveedor({ tasaInteresMoraAnual: 80 });
      expect(await obtener(original.compromisos[1].id)).toMatchObject({
        identificador: `${original.denominacion} · 2/3`,
        plazoPagoDias: 60,
        fechaVencimiento: sumarDias(emision, 60),
        tasaInteresMoraAnual: 36,
        facturaOrigen: { id: original.id, estado: 'IMPUTADO', importeTotal: 900 },
      });
    });

    it('una factura imputada no genera compromisos de nuevo al recalcular su grupo', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 20]]);
      const original = await c.facturarLinea(orden, 10);
      await c.recibir([], [[orden.lineas[0]!]], { facturaIds: [original.id] });
      await c.acreditar(original, 2);
      const { compromisos } = await c.obtener(original.id);
      // La nota no modifica el compromiso: su importe va al saldo a favor
      expect(compromisos).toEqual([expect.objectContaining({ montoTotal: 1210, montoPendiente: 1210 })]);
    });
  });

  describe('Vencimiento y mora', () => {
    it('RNS-CPG-06: VENCIDO se infiere y el interés corre desde el día siguiente al vencimiento', async () => {
      const vencida = await c.facturarServicio(servicio, 10_000, { fechaEmision: sumarDias(hoy, -10) });
      expect(await obtener(vencida.compromisos[0].id)).toMatchObject({
        estado: 'PENDIENTE',
        vencido: true,
        porVencer: false,
        diasAtraso: 10,
        interesMora: 98.63,
        montoPendiente: 10_000,
      });
      const delDia = await c.facturarServicio(servicio, 10_000);
      expect(await obtener(delDia.compromisos[0].id)).toMatchObject({
        vencido: false,
        porVencer: true,
        diasAtraso: 0,
        interesMora: 0,
      });
    });
  });

  describe('GET /api/compromisos-pago', () => {
    it('filtra por estado guardado o inferido, factura, proveedor y vencimiento', async () => {
      const vencida = await c.facturarServicio(servicio, 100, { fechaEmision: sumarDias(hoy, -3) });
      const proxima = await c.facturarServicio(servicio, 300, {
        condicionPagoId: tresCuotas,
        fechaEmision: sumarDias(hoy, -23),
      });
      const ids = async (query: object) =>
        (await consultar('', query).expect(200)).body.datos.map((fila: { id: number }) => fila.id);
      const [primera, segunda, tercera] = proxima.compromisos.map((fila: { id: number }) => fila.id);

      expect(await ids({})).toEqual([vencida.compromisos[0].id, primera, segunda, tercera]);
      expect(await ids({ estado: 'VENCIDO' })).toEqual([vencida.compromisos[0].id]);
      // Sin configuración guardada rigen 7 días, inclusive
      expect(await ids({ estado: 'POR_VENCER' })).toEqual([primera]);
      expect(await ids({ estado: 'PENDIENTE' })).toHaveLength(4);
      expect(await ids({ estado: 'PAGADO' })).toEqual([]);
      expect(await ids({ facturaId: proxima.id, desde: sumarDias(hoy, 8), hasta: sumarDias(hoy, 40) })).toEqual([segunda]);
      expect(await ids({ q: String(vencida.numero) })).toEqual([vencida.compromisos[0].id]);
      expect(await ids({ q: 'rigolleau', orden: 'monto', direccion: 'desc' })).toHaveLength(4);
      expect(await ids({ proveedorId: compras.otroProveedorId })).toEqual([]);
      const invalido = await consultar('', { desde: hoy, hasta: sumarDias(hoy, -1) }).expect(400);
      expect(invalido.body.campos).toEqual({ hasta: 'FORMATO_INVALIDO' });
    });

    it('exige compras:gestionar', async () => {
      const deposito = await compras.sesion('deposito', ['recepciones:registrar', 'proveedores:gestionar']);
      await consultar('', {}, deposito).expect(403);
      await publicar('/1/reclamo', { motivo: 'Diferencia.' }, deposito).expect(403);
      await consultar('/999999').expect(404);
    });
  });

  describe('Reclamo (RNS-CPG-06)', () => {
    it('se abre con su motivo, la mora sigue corriendo y al resolverse vuelve a PENDIENTE', async () => {
      const { compromisos } = await c.facturarServicio(servicio, 10_000, { fechaEmision: sumarDias(hoy, -10) });
      const id = compromisos[0].id as number;
      const { body } = await publicar(`/${id}/reclamo`, { motivo: '  Diferencia de precio.  ' }).expect(200);
      expect(body.datos).toMatchObject({
        estado: 'EN_RECLAMO',
        motivoReclamo: 'Diferencia de precio.',
        vencido: true,
        interesMora: 98.63,
      });
      expect((await consultar('', { estado: 'VENCIDO' }).expect(200)).body.total).toBe(1);
      const repetido = await publicar(`/${id}/reclamo`, { motivo: 'Otra vez.' }).expect(409);
      expect(repetido.body.code).toBe('COMPROMISO_PAGO_NO_RECLAMABLE');

      const resuelto = await publicar(`/${id}/reclamo/resolver`).expect(200);
      expect(resuelto.body.datos).toMatchObject({ estado: 'PENDIENTE', motivoReclamo: null });
      expect((await publicar(`/${id}/reclamo/resolver`).expect(409)).body.code).toBe('COMPROMISO_PAGO_SIN_RECLAMO');
    });

    it('el motivo es obligatorio, de hasta 500 caracteres', async () => {
      const { compromisos } = await c.facturarServicio(servicio, 100);
      const ruta = `/${compromisos[0].id}/reclamo`;
      expect((await publicar(ruta, { motivo: '  ' }).expect(400)).body.campos).toEqual({ motivo: 'DEMASIADO_CORTO' });
      expect((await publicar(ruta, { motivo: 'x'.repeat(501) }).expect(400)).body.campos).toEqual({
        motivo: 'DEMASIADO_LARGO',
      });
    });

    it('la auditoría registra cada cambio de estado y el historial muestra los reclamos con su motivo', async () => {
      const { compromisos } = await c.facturarServicio(servicio, 100);
      const id = compromisos[0].id as number;
      for (const motivo of ['Diferencia de precio.', 'Falta la nota de crédito.']) {
        await publicar(`/${id}/reclamo`, { motivo }).expect(200);
        await publicar(`/${id}/reclamo/resolver`).expect(200);
      }
      const registros = await contexto.orm.em.fork().find(ObjetoAuditoria, { entidad: 'COMPROMISO_PAGO', idEntidad: id });
      expect(registros.map((registro) => registro.motivoSistema)).toEqual(
        expect.arrayContaining([
          'ALTA_estado_FROM_NULL_TO_PENDIENTE',
          'MODIFICACION_estado_FROM_PENDIENTE_TO_EN_RECLAMO',
          'MODIFICACION_motivo_reclamo_FROM_NULL_TO_Diferencia de precio.',
          'MODIFICACION_estado_FROM_EN_RECLAMO_TO_PENDIENTE',
        ]),
      );
      const { historial } = await obtener(id);
      expect(historial.map(({ hecho, motivo, usuario }: Record<string, unknown>) => [hecho, motivo, usuario])).toEqual([
        ['GENERADO', null, 'gerente'],
        ['RECLAMO_ABIERTO', 'Diferencia de precio.', 'gerente'],
        ['RECLAMO_RESUELTO', null, 'gerente'],
        ['RECLAMO_ABIERTO', 'Falta la nota de crédito.', 'gerente'],
        ['RECLAMO_RESUELTO', null, 'gerente'],
      ]);
    });
  });
});
