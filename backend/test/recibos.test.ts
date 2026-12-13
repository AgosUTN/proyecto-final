import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Recibo } from '../src/modules/recibos/recibo.entity';
import { importeEnLetras } from '../src/shared/importe-en-letras';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { textoDelPdf } from './apoyo/pdf';
import { cambiarFiscales, DATOS_DE_FACTURA, prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

const RUTA = '/api/recibos';
const DIRECCION = {
  calle: 'Av. Pellegrini',
  numero: '1250',
  piso: null,
  departamento: null,
  codigoPostal: '2000',
  localidad: 'Rosario',
  provincia: 'SANTA_FE',
};

/** Decisiones de implementación, RECIBO. */
describe('Recibos de cobros a mayoristas', () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;
  let clienteId: number;
  let venta: { id: number; cuotas: { id: number }[] };

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', e.cookie);
  const cobrar = (cuerpo: Record<string, unknown> = {}) =>
    con(request(contexto.app).post(`/api/ventas/${venta.id}/cuotas/${venta.cuotas[0].id}/cobrar`)).send({
      monto: 6000,
      medioPago: 'TRANSFERENCIA',
      referencia: 'CVU 0000031',
      ...cuerpo,
    });
  const anular = (id: number) => con(request(contexto.app).post(`${RUTA}/${id}/anular`));
  const pdfDe = async (id: number) => {
    const { body } = await con(request(contexto.app).get(`${RUTA}/${id}/archivo`))
      .buffer(true)
      .parse((respuesta, listo) => {
        const partes: Buffer[] = [];
        respuesta.on('data', (parte: Buffer) => partes.push(parte));
        respuesta.on('end', () => listo(null, Buffer.concat(partes)));
      })
      .expect(200);
    return textoDelPdf(body);
  };

  beforeEach(async () => {
    e = await prepararEscenarioDeVentas(contexto);
    await cambiarFiscales(contexto, DATOS_DE_FACTURA);
    const cliente = await con(request(contexto.app).post('/api/clientes-mayoristas')).send({
      razonSocial: 'Regalería del Litoral S.R.L.',
      cuit: '20-12345678-6',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
      emailFacturacion: 'facturas@litoral.test',
      telefono: '0341 455-1234',
      usuarioId: null,
      direccionFiscal: DIRECCION,
      direccionEntrega: DIRECCION,
      limiteCredito: 50000,
      plazoPagoDefault: 30,
    });
    clienteId = cliente.body.datos?.id;
    const { body } = await con(request(contexto.app).post('/api/ventas/mayoristas'))
      .send({
        clienteMayoristaId: clienteId,
        medioPago: 'EFECTIVO',
        lineas: [{ varianteId: e.variantes[0], cantidad: 4, precioUnitario: 4000 }],
      })
      .expect(201);
    venta = body.datos;
  });

  it('cada cobro emite su recibo, con el saldo anterior y el medio de pago', async () => {
    const { body } = await cobrar().expect(200);
    expect(body.datos.recibo).toMatchObject({
      numero: expect.stringMatching(/^R-\d{5}$/),
      ventaId: venta.id,
      numeroCuota: 1,
      cantidadCuotas: 1,
      saldoAnterior: 16000,
      importe: 6000,
      medioPago: 'TRANSFERENCIA',
      referencia: 'CVU 0000031',
      fechaAnulacion: null,
    });
    await cobrar({ monto: 10000, medioPago: 'EFECTIVO', referencia: null }).expect(200);

    const listado = await con(request(contexto.app).get(RUTA).query({ clienteMayoristaId: clienteId })).expect(200);
    expect(listado.body.total).toBe(2);
    expect(listado.body.datos.map((r: { importe: number }) => r.importe)).toEqual([10000, 6000]);
    const otro = await con(request(contexto.app).get(RUTA).query({ clienteMayoristaId: clienteId + 1 })).expect(200);
    expect(otro.body.total).toBe(0);
  });

  it('RG 1415: el archivo lleva la leyenda que lo distingue de una factura y el importe en letras', async () => {
    const { body } = await cobrar().expect(200);
    const texto = await pdfDe(body.datos.recibo.id);
    expect(texto).toContain('DOCUMENTO NO VÁLIDO COMO FACTURA');
    expect(texto).toContain('Regalería del Litoral');
    expect(texto).toContain('seis mil con 00/100');
  });

  it('anular un recibo restituye el saldo de la cuota y conserva el recibo', async () => {
    const { body } = await cobrar({ monto: 16000 }).expect(200);
    const { id } = body.datos.recibo;
    const anulado = await anular(id).expect(200);
    expect(anulado.body.datos.fechaAnulacion).toEqual(expect.any(String));

    const { body: detalle } = await e.obtener(venta.id).expect(200);
    expect(detalle.datos.cuotas[0]).toMatchObject({ importeCobrado: 0, saldo: 16000, fechaPago: null });
    expect(await contexto.orm.em.fork().count(Recibo, {})).toBe(1);
    expect(await pdfDe(id)).toContain('RECIBO ANULADO');
    expect((await anular(id).expect(409)).body.code).toBe('RECIBO_YA_ANULADO');
  });

  it('no anula el recibo de una venta cancelada', async () => {
    const { body } = await cobrar().expect(200);
    await con(request(contexto.app).post(`/api/ventas/${venta.id}/cancelar`)).expect(200);
    expect((await anular(body.datos.recibo.id).expect(409)).body.code).toBe('RECIBO_VENTA_CANCELADA');
  });

  it('valida el medio de pago y exige el permiso para administrar mayoristas', async () => {
    expect((await cobrar({ medioPago: 'CREDITO' }).expect(400)).body.campos).toEqual({ medioPago: 'VALOR_NO_PERMITIDO' });
    await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:leer'] });
    const vendedor = await iniciarSesion(contexto.app, 'vendedor');
    await request(contexto.app).get(RUTA).set('Cookie', vendedor).expect(403);
  });

  it('escribe los importes en letras', () => {
    expect(importeEnLetras(1_800_050)).toBe('dieciocho mil con 50/100');
    expect(importeEnLetras(12_100_000)).toBe('ciento veintiún mil con 00/100');
    expect(importeEnLetras(123_174_200)).toBe('un millón doscientos treinta y un mil setecientos cuarenta y dos con 00/100');
    expect(importeEnLetras(10_000)).toBe('cien con 00/100');
  });
});
