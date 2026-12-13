import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Archivo } from '../src/modules/archivos/archivo.entity';
import { Comprobante, LetraComprobante, TipoComprobante } from '../src/modules/comprobantes/comprobante.entity';
import { comprobantesService, letraDeFactura } from '../src/modules/comprobantes/comprobantes.service';
import { denominacionDeComprobante, numeroDeComprobante } from '../src/modules/comprobantes/numero-comprobante';
import { Venta } from '../src/modules/ventas/venta.entity';
import { CondicionIva } from '../src/shared/condicion-iva';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { textoDelPdf } from './apoyo/pdf';
import { DATOS_DE_FACTURA, cambiarFiscales, prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

const RUTA = '/api/comprobantes';
const RECEPTOR_INSCRIPTO = { cuit: '20123456786', razonSocial: 'Juan Pérez', condicionIva: 'RESPONSABLE_INSCRIPTO', domicilio: 'San Martín 1240, Rafaela' };

describe('Letra y número de un comprobante', () => {
  it('la letra de la factura surge de la condición del negocio y la del receptor', () => {
    const { RESPONSABLE_INSCRIPTO, MONOTRIBUTISTA, CONSUMIDOR_FINAL, EXENTO, NO_RESPONSABLE } = CondicionIva;
    expect(letraDeFactura(RESPONSABLE_INSCRIPTO, RESPONSABLE_INSCRIPTO)).toBe('A');
    expect(letraDeFactura(RESPONSABLE_INSCRIPTO, MONOTRIBUTISTA)).toBe('A');
    expect(letraDeFactura(RESPONSABLE_INSCRIPTO, CONSUMIDOR_FINAL)).toBe('B');
    expect(letraDeFactura(RESPONSABLE_INSCRIPTO, EXENTO)).toBe('B');
    expect(letraDeFactura(RESPONSABLE_INSCRIPTO, NO_RESPONSABLE)).toBe('B');
    expect(letraDeFactura(RESPONSABLE_INSCRIPTO, null)).toBe('B');
    expect(letraDeFactura(MONOTRIBUTISTA, RESPONSABLE_INSCRIPTO)).toBe('C');
    expect(letraDeFactura(EXENTO, null)).toBe('C');
  });

  it('el número completo lleva cinco dígitos de punto de venta y ocho de número', () => {
    expect(numeroDeComprobante(1, 12)).toBe('00001-00000012');
    const factura = { tipo: TipoComprobante.FACTURA, letra: LetraComprobante.B, puntoVenta: 3, numero: 40 };
    expect(denominacionDeComprobante(factura)).toBe('Factura B 00003-00000040');
    const ticket = { tipo: TipoComprobante.TICKET, letra: LetraComprobante.NO_APLICA, puntoVenta: 1, numero: 7 };
    expect(denominacionDeComprobante(ticket)).toBe('Ticket 00001-00000007');
  });
});

describe('Comprobantes', () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;

  beforeEach(async () => {
    e = await prepararEscenarioDeVentas(contexto);
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', e.cookie);
  const facturar = (ventaId: number, receptor?: Record<string, unknown>) =>
    con(request(contexto.app).post(`${RUTA}/facturar`)).send({ ventaId, ...(receptor && { receptor }) });
  const comprobantesDe = (ventaId: number) =>
    contexto.orm.em.fork().find(Comprobante, { venta: ventaId }, { orderBy: { id: 'asc' } });
  const notaDeCredito = (ventaId: number, importe?: number) =>
    contexto.enContexto(() => comprobantesService.emitirNotaDeCredito(ventaId, importe));
  /** Descarga el archivo de un comprobante como bytes. */
  const archivo = (id: number, cookie = e.cookie) =>
    request(contexto.app)
      .get(`${RUTA}/${id}/archivo`)
      .set('Cookie', cookie)
      .buffer(true)
      .parse((respuesta, listo) => {
        const partes: Buffer[] = [];
        respuesta.on('data', (parte: Buffer) => partes.push(parte));
        respuesta.on('end', () => listo(null, Buffer.concat(partes)));
      });

  describe('Ticket', () => {
    it('RNS-VENTA-04 y RNS-CMP-04: la venta completada emite su ticket por los importes de la venta', async () => {
      const { body } = await e.registrar().expect(201);
      expect(body.datos.comprobantes).toEqual([
        {
          id: expect.any(Number),
          tipo: 'TICKET',
          letra: 'NO_APLICA',
          numeroCompleto: '00001-00000001',
          denominacion: 'Ticket 00001-00000001',
          fechaEmision: expect.any(String),
          importeTotal: 9000,
          tipoAutorizacion: null,
          codigoAutorizacion: null,
          motivoRechazoAutorizacion: null,
          comprobanteOriginalId: null,
          saldo: 9000,
          notaCredito: null,
        },
      ]);

      const [ticket] = await comprobantesDe(body.datos.id);
      // 900.000 × 21 / 121 = 156.198,35
      expect(ticket).toMatchObject({
        importeTotal: 900_000,
        importeIva: 156_198,
        importeNeto: 743_802,
        importeExento: 0,
        // RNS-CMP-05
        cuitEmisor: '30712345671',
        puntoVenta: 1,
      });
      // RNS-CMP-06: el ticket no lleva autorización de ARCA
      expect(ticket!.tipoAutorizacion ?? null).toBeNull();
    });

    it('la venta con el cobro en proceso emite su ticket cuando el cobro se aprueba', async () => {
      const { body: pendiente } = await e.registrar({ medioPago: 'DEBITO' }).expect(201);
      expect(pendiente.datos.comprobantes).toEqual([]);
      const { body } = await con(request(contexto.app).post(`/api/ventas/${pendiente.datos.id}/confirmar-cobro`)).expect(200);
      expect(body.datos.comprobantes).toEqual([expect.objectContaining({ tipo: 'TICKET', importeTotal: 9000 })]);
    });

    it('RNS-CMP-07: los tickets se numeran en forma correlativa por punto de venta', async () => {
      await e.registrar().expect(201);
      await e.registrar().expect(201);
      await cambiarFiscales(contexto, { puntoVenta: 2 });
      await e.registrar().expect(201);
      await cambiarFiscales(contexto, { puntoVenta: 1 });
      const { body } = await e.registrar().expect(201);
      expect(body.datos.comprobantes[0].numeroCompleto).toBe('00001-00000003');
      const numeros = (await contexto.orm.em.fork().find(Comprobante, {}, { orderBy: { id: 'asc' } })).map(
        (c) => `${c.puntoVenta}-${c.numero}`,
      );
      expect(numeros).toEqual(['1-1', '1-2', '2-1', '1-3']);
    });

    it('RNS-CMP-07: las ventas simultáneas no repiten ni saltean números', async () => {
      const respuestas = await Promise.all([1, 2, 3, 4].map(() => e.registrar({ lineas: [{ varianteId: e.variantes[0], cantidad: 1 }] })));
      for (const respuesta of respuestas) expect(respuesta.status).toBe(201);
      const numeros = (await contexto.orm.em.fork().find(Comprobante, {})).map((c) => c.numero).sort((a, b) => a - b);
      expect(numeros).toEqual([1, 2, 3, 4]);
    });
  });

  describe('POST /api/comprobantes/facturar', () => {
    it('emite la factura B de una venta a un consumidor final y deja la venta facturada', async () => {
      const { body: venta } = await e.registrar().expect(201);
      const { body } = await facturar(venta.datos.id).expect(201);
      expect(body.datos).toMatchObject({
        tipo: 'FACTURA',
        letra: 'B',
        numeroCompleto: '00001-00000001',
        importeTotal: 9000,
        importeIva: 1561.98,
        importeNeto: 7438.02,
        importeExento: 0,
        ventaId: venta.datos.id,
        venta: venta.datos.numero,
        cuitReceptor: null,
        comprobanteOriginalId: null,
        // RNS-CMP-06: ARCA autoriza la factura al emitirla (acá, el simulador)
        tipoAutorizacion: 'CAE',
        codigoAutorizacion: expect.stringMatching(/^\d{14}$/),
        fechaVencimientoAutorizacion: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        motivoRechazoAutorizacion: null,
      });

      const { body: consulta } = await e.obtener(venta.datos.id).expect(200);
      expect(consulta.datos.estadoFacturacion).toBe('FACTURADA');
      // RNS-CMP-01: el ticket y la factura
      expect(consulta.datos.comprobantes.map((c: { denominacion: string }) => c.denominacion)).toEqual([
        'Ticket 00001-00000001',
        'Factura B 00001-00000001',
      ]);

      const repetida = await facturar(venta.datos.id).expect(409);
      expect(repetida.body.code).toBe('COMPROBANTE_VENTA_YA_FACTURADA');
    });

    it('RNS-CMP-05: emite la factura A con los datos del receptor de la venta', async () => {
      const { body: venta } = await e.registrar({ receptor: RECEPTOR_INSCRIPTO }).expect(201);
      const { body } = await facturar(venta.datos.id).expect(201);
      expect(body.datos).toMatchObject({
        letra: 'A',
        numero: 1,
        cuitReceptor: '20123456786',
        razonSocialReceptor: 'Juan Pérez',
        condicionIvaReceptor: 'RESPONSABLE_INSCRIPTO',
      });
    });

    it('factura a pedido del cliente una venta registrada sin sus datos', async () => {
      const { body: venta } = await e.registrar().expect(201);
      expect(venta.datos.estadoFacturacion).toBe('SIN_FACTURAR');
      const { body } = await facturar(venta.datos.id, RECEPTOR_INSCRIPTO).expect(201);
      expect(body.datos).toMatchObject({ letra: 'A', cuitReceptor: '20123456786' });
      const { body: consulta } = await e.obtener(venta.datos.id).expect(200);
      expect(consulta.datos).toMatchObject({
        estadoFacturacion: 'FACTURADA',
        receptor: { cuit: '20123456786', razonSocial: 'Juan Pérez' },
      });

      const invalido = await facturar(venta.datos.id, { condicionIva: 'RESPONSABLE_INSCRIPTO' }).expect(400);
      expect(invalido.body.campos).toEqual({
        'receptor.cuit': 'REQUERIDO',
        'receptor.razonSocial': 'REQUERIDO',
        'receptor.domicilio': 'REQUERIDO',
      });
    });

    it('emite la factura C si el negocio es monotributista', async () => {
      await cambiarFiscales(contexto, { condicionIva: CondicionIva.MONOTRIBUTISTA });
      const { body: venta } = await e.registrar({ receptor: RECEPTOR_INSCRIPTO }).expect(201);
      const { body } = await facturar(venta.datos.id).expect(201);
      expect(body.datos).toMatchObject({ letra: 'C', numero: 1 });
    });

    it('RNS-CMP-07: cada letra lleva su propia numeración', async () => {
      const { body: primera } = await e.registrar().expect(201);
      const { body: segunda } = await e.registrar({ receptor: RECEPTOR_INSCRIPTO }).expect(201);
      const { body: tercera } = await e.registrar().expect(201);
      expect((await facturar(primera.datos.id).expect(201)).body.datos.numeroCompleto).toBe('00001-00000001');
      expect((await facturar(segunda.datos.id).expect(201)).body.datos).toMatchObject({ letra: 'A', numero: 1 });
      expect((await facturar(tercera.datos.id).expect(201)).body.datos).toMatchObject({ letra: 'B', numero: 2 });
    });

    it('no factura una venta pendiente de cobro', async () => {
      const { body: venta } = await e.registrar({ medioPago: 'DEBITO' }).expect(201);
      const { body } = await facturar(venta.datos.id).expect(409);
      expect(body.code).toBe('COMPROBANTE_VENTA_NO_FACTURABLE');
      await facturar(999_999).expect(404);
    });

    it('exige identificar al comprador desde el importe que fija ARCA', async () => {
      const { body: venta } = await e.registrar().expect(201);
      await cambiarFiscales(contexto, { montoIdentificacionConsumidorFinal: 900_000 });
      const { body } = await facturar(venta.datos.id).expect(409);
      expect(body.code).toBe('COMPROBANTE_RECEPTOR_SIN_IDENTIFICAR');

      const identificada = await facturar(venta.datos.id, { tipoDocumento: 'DNI', numeroDocumento: '30123456' }).expect(201);
      expect(identificada.body.datos).toMatchObject({
        letra: 'B',
        tipoDocumentoReceptor: 'DNI',
        numeroDocumentoReceptor: '30123456',
      });
    });

    it('requiere el permiso de registrar ventas', async () => {
      const { body: venta } = await e.registrar().expect(201);
      await crearUsuario(contexto.orm, { nombreUsuario: 'administrativo', permisos: ['ventas:leer'] });
      const otra = await iniciarSesion(contexto.app, 'administrativo');
      await request(contexto.app).post(`${RUTA}/facturar`).set('Cookie', otra).send({ ventaId: venta.datos.id }).expect(403);
    });
  });

  describe('POST /api/comprobantes/facturar-lote', () => {
    it('factura las ventas posibles e informa el motivo de las demás', async () => {
      const { body: primera } = await e.registrar().expect(201);
      const { body: segunda } = await e.registrar().expect(201);
      const { body: pendiente } = await e.registrar({ medioPago: 'DEBITO' }).expect(201);
      await facturar(segunda.datos.id).expect(201);

      const { body } = await con(request(contexto.app).post(`${RUTA}/facturar-lote`))
        .send({ ventaIds: [primera.datos.id, segunda.datos.id, pendiente.datos.id, 999_999] })
        .expect(200);
      expect(body.datos.emitidos).toEqual([
        expect.objectContaining({ ventaId: primera.datos.id, letra: 'B', numero: 2 }),
      ]);
      expect(body.datos.rechazadas).toEqual([
        { ventaId: segunda.datos.id, code: 'COMPROBANTE_VENTA_YA_FACTURADA', mensaje: expect.any(String), detalle: null },
        { ventaId: pendiente.datos.id, code: 'COMPROBANTE_VENTA_NO_FACTURABLE', mensaje: expect.any(String), detalle: null },
        { ventaId: 999_999, code: 'NO_ENCONTRADO', mensaje: expect.any(String), detalle: null },
      ]);
      const venta = await contexto.orm.em.fork().findOneOrFail(Venta, primera.datos.id);
      expect(venta.estadoFacturacion).toBe('FACTURADA');
    });

    it('rechaza un lote vacío o con ventas repetidas', async () => {
      const lote = (ventaIds: number[]) => con(request(contexto.app).post(`${RUTA}/facturar-lote`)).send({ ventaIds });
      await lote([]).expect(400);
      await lote([1, 1]).expect(400);
    });
  });

  describe('Nota de crédito', () => {
    it('RNS-CMP-02: la nota de una venta con ticket referencia el ticket y lleva su letra', async () => {
      const { body: venta } = await e.registrar().expect(201);
      await notaDeCredito(venta.datos.id);
      const [ticket, nota] = await comprobantesDe(venta.datos.id);
      expect(nota).toMatchObject({
        tipo: 'NOTA_CREDITO',
        letra: 'NO_APLICA',
        numero: 1,
        importeTotal: ticket!.importeTotal,
        importeIva: ticket!.importeIva,
        importeNeto: ticket!.importeNeto,
      });
      expect(nota!.comprobanteOriginal?.id).toBe(ticket!.id);
      expect(nota!.tipoAutorizacion ?? null).toBeNull();
    });

    it('RNS-CMP-02: la nota de una venta facturada referencia la factura', async () => {
      const { body: venta } = await e.registrar().expect(201);
      const { body: factura } = await facturar(venta.datos.id).expect(201);
      await notaDeCredito(venta.datos.id);
      const comprobantes = await comprobantesDe(venta.datos.id);
      const nota = comprobantes.at(-1)!;
      expect(nota).toMatchObject({ tipo: 'NOTA_CREDITO', letra: 'B', tipoAutorizacion: 'CAE' });
      expect(nota.comprobanteOriginal?.id).toBe(factura.datos.id);

      const { body } = await e.obtener(venta.datos.id).expect(200);
      expect(body.datos.comprobantes.at(-1)).toMatchObject({
        denominacion: 'Nota de crédito B 00001-00000001',
        comprobanteOriginalId: factura.datos.id,
      });
    });

    it('RNS-CMP-02: las notas parciales no superan el total del comprobante original', async () => {
      const { body: venta } = await e.registrar().expect(201);
      await notaDeCredito(venta.datos.id, 300_000);
      await expect(notaDeCredito(venta.datos.id, 600_001)).rejects.toMatchObject({
        code: 'COMPROBANTE_NOTA_EXCEDE_ORIGINAL',
      });
      // Sin importe, la nota es por el saldo
      await notaDeCredito(venta.datos.id);
      await expect(notaDeCredito(venta.datos.id)).rejects.toMatchObject({ code: 'COMPROBANTE_NOTA_EXCEDE_ORIGINAL' });

      const [ticket, parcial, saldo] = await comprobantesDe(venta.datos.id);
      // 300.000 × 156.198 / 900.000 = 52.066
      expect(parcial).toMatchObject({ importeTotal: 300_000, importeIva: 52_066, importeNeto: 247_934 });
      expect(saldo).toMatchObject({ importeTotal: 600_000, numero: 2 });
      expect(parcial!.importeIva + saldo!.importeIva).toBe(ticket!.importeIva);
      expect(parcial!.importeNeto + saldo!.importeNeto).toBe(ticket!.importeNeto);
    });

    it('no emite la nota de una venta sin comprobantes', async () => {
      const { body: venta } = await e.registrar({ medioPago: 'DEBITO' }).expect(201);
      await expect(notaDeCredito(venta.datos.id)).rejects.toMatchObject({ code: 'COMPROBANTE_SIN_ORIGINAL' });
    });
  });

  describe('GET /api/comprobantes/:id/archivo', () => {
    it('genera el PDF del ticket la primera vez y devuelve el mismo archivo después', async () => {
      const { body: venta } = await e.registrar({
        lineas: [
          { varianteId: e.variantes[0], cantidad: 2, descuentoAplicado: 10 },
          { varianteId: e.variantes[1], cantidad: 1 },
        ],
      }).expect(201);
      const id = venta.datos.comprobantes[0].id;

      const primera = await archivo(id).expect(200);
      expect(primera.headers['content-type']).toContain('application/pdf');
      expect(primera.headers['content-disposition']).toBe('inline; filename="ticket-00001-00000001.pdf"');
      expect((primera.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

      const segunda = await archivo(id).expect(200);
      expect(Buffer.compare(primera.body as Buffer, segunda.body as Buffer)).toBe(0);
      expect(await contexto.orm.em.fork().count(Archivo, { tipo: 'application/pdf' })).toBe(1);
      const ticket = await contexto.orm.em.fork().findOneOrFail(Comprobante, id);
      expect(ticket.archivoPdf).toEqual(expect.any(String));
    });

    it('genera el PDF de una factura A, de una factura B con envío y de una nota de crédito', async () => {
      const { body: conCuit } = await e.registrar({ receptor: RECEPTOR_INSCRIPTO }).expect(201);
      const { body: facturaA } = await facturar(conCuit.datos.id).expect(201);
      const { body: comun } = await e.registrar().expect(201);
      const { body: facturaB } = await facturar(comun.datos.id).expect(201);
      const nota = await notaDeCredito(comun.datos.id, 100_000);

      for (const id of [facturaA.datos.id, facturaB.datos.id, nota.id]) {
        const respuesta = await archivo(id).expect(200);
        expect((respuesta.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
        expect((respuesta.body as Buffer).length).toBeGreaterThan(1000);
      }
    });

    it('RG 1415 y RG 5003: la factura en tira lleva su CAE, el domicilio del receptor y la leyenda del monotributista', async () => {
      const { body: venta } = await e
        .registrar({ receptor: { ...RECEPTOR_INSCRIPTO, condicionIva: 'MONOTRIBUTISTA' } })
        .expect(201);
      const { body: factura } = await facturar(venta.datos.id).expect(201);
      const tira = await con(request(contexto.app).get(`${RUTA}/${factura.datos.id}/archivo`).query({ formato: 'TIRA' }))
        .buffer(true)
        .parse((respuesta, listo) => {
          const partes: Buffer[] = [];
          respuesta.on('data', (parte: Buffer) => partes.push(parte));
          respuesta.on('end', () => listo(null, Buffer.concat(partes)));
        })
        .expect(200);
      const texto = textoDelPdf(tira.body as Buffer).replace(/\s+/g, ' ');
      expect(texto).toContain('FACTURA A');
      expect(texto).toContain('San Martín 1240, Rafaela');
      expect(texto).toContain('El crédito fiscal discriminado');
      expect(texto).toContain('CAE');
      // El archivo guardado sigue siendo la hoja A4
      const hoja = await archivo(factura.datos.id).expect(200);
      expect((hoja.body as Buffer).length).not.toBe((tira.body as Buffer).length);
    });

    it('el PDF del ticket y de la factura de una venta cancelada conserva las líneas vendidas', async () => {
      const { body: venta } = await e.registrar().expect(201);
      await facturar(venta.datos.id).expect(201);
      await con(request(contexto.app).post(`/api/ventas/${venta.datos.id}/cancelar`)).expect(200);

      const comprobantes = await comprobantesDe(venta.datos.id);
      expect(comprobantes.map((c) => c.tipo)).toEqual(['TICKET', 'FACTURA', 'NOTA_CREDITO']);
      for (const comprobante of comprobantes) {
        const respuesta = await archivo(comprobante.id).expect(200);
        expect(textoDelPdf(respuesta.body as Buffer)).toContain(venta.datos.lineas[0].producto);
      }
    });

    it('la nota de la cancelación lleva los datos que exige ARCA, el comprobante asociado y el motivo', async () => {
      await cambiarFiscales(contexto, DATOS_DE_FACTURA);
      const { body: venta } = await e.registrar().expect(201);
      const { body: factura } = await facturar(venta.datos.id).expect(201);
      await con(request(contexto.app).post(`/api/ventas/${venta.datos.id}/cancelar`)).expect(200);
      const nota = (await comprobantesDe(venta.datos.id)).at(-1)!;

      const texto = textoDelPdf((await archivo(nota.id).expect(200)).body as Buffer);
      for (const dato of [
        'ORIGINAL',
        'Nota de crédito',
        'Cód. 08',
        DATOS_DE_FACTURA.domicilioComercial,
        DATOS_DE_FACTURA.ingresosBrutos,
        '01/03/1996',
        'Factura B 00001-00000001',
        `Anulación total de la venta ${venta.datos.numero}`,
        'Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)',
        'IVA Contenido',
      ]) {
        expect(texto).toContain(dato);
      }
      expect(texto).not.toContain('NO VÁLIDO COMO FACTURA');
    });

    it('la nota de un ticket es un documento interno en hoja A4, con letra X y sin código de ARCA', async () => {
      const { body: venta } = await e.registrar().expect(201);
      await con(request(contexto.app).post(`/api/ventas/${venta.datos.id}/cancelar`)).expect(200);
      const nota = (await comprobantesDe(venta.datos.id)).at(-1)!;
      expect(nota).toMatchObject({ tipo: 'NOTA_CREDITO', letra: 'NO_APLICA' });

      const pdf = (await archivo(nota.id).expect(200)).body as Buffer;
      expect(pdf.toString('latin1')).toContain('/MediaBox [0 0 595.28 841.89]');
      const texto = textoDelPdf(pdf);
      expect(texto).toContain('DOCUMENTO NO VÁLIDO COMO FACTURA');
      expect(texto).toContain('Comprobante asociado: Ticket 00001-00000001');
      expect(texto).not.toContain('Cód. ');
      expect(texto).not.toContain('CAE');
    });

    it('sin los datos del negocio, el archivo de una factura no queda guardado y los toma al completarlos', async () => {
      const { body: venta } = await e.registrar().expect(201);
      const { body: factura } = await facturar(venta.datos.id).expect(201);
      const sinDatos = await archivo(factura.datos.id).expect(200);
      expect(sinDatos.headers['cache-control']).toBe('no-store');
      expect(textoDelPdf(sinDatos.body as Buffer)).not.toContain('Domicilio comercial');

      await cambiarFiscales(contexto, DATOS_DE_FACTURA);
      const completo = await archivo(factura.datos.id).expect(200);
      expect(completo.headers['cache-control']).toBe('private, no-cache');
      expect(textoDelPdf(completo.body as Buffer)).toContain(DATOS_DE_FACTURA.domicilioComercial);
    });

    it('lo descarga quien registra ventas; sin permisos de ventas responde 403', async () => {
      const { body: venta } = await e.registrar().expect(201);
      const id = venta.datos.comprobantes[0].id;
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar'] });
      await crearUsuario(contexto.orm, { nombreUsuario: 'deposito', permisos: ['stock:leer'] });
      await archivo(id, await iniciarSesion(contexto.app, 'vendedora')).expect(200);
      await request(contexto.app).get(`${RUTA}/${id}/archivo`).set('Cookie', await iniciarSesion(contexto.app, 'deposito')).expect(403);
      await request(contexto.app).get(`${RUTA}/999999/archivo`).set('Cookie', e.cookie).expect(404);
    });
  });

  describe('GET /api/comprobantes', () => {
    it('lista los comprobantes del más reciente al más antiguo, con sus filtros', async () => {
      const { body: primera } = await e.registrar().expect(201);
      const { body: segunda } = await e.registrar({ receptor: RECEPTOR_INSCRIPTO }).expect(201);
      const { body: factura } = await facturar(segunda.datos.id).expect(201);

      const listar = (query: Record<string, unknown> = {}) => con(request(contexto.app).get(RUTA)).query(query).expect(200);
      const todos = await listar();
      expect(todos.body).toMatchObject({ total: 3, pagina: 1 });
      expect(todos.body.datos[0]).toMatchObject({ id: factura.datos.id, tipo: 'FACTURA', letra: 'A' });

      const ids = async (query: Record<string, unknown>) =>
        (await listar(query)).body.datos.map((c: { id: number }) => c.id);
      expect(await ids({ tipo: 'FACTURA' })).toEqual([factura.datos.id]);
      expect(await ids({ letra: 'NO_APLICA' })).toHaveLength(2);
      expect(await ids({ tipoAutorizacion: 'CAE' })).toEqual([factura.datos.id]);
      expect(await ids({ tipoAutorizacion: 'SIN_AUTORIZACION' })).toEqual([]);
      expect(await ids({ ventaId: primera.datos.id })).toEqual([primera.datos.comprobantes[0].id]);
      expect(await ids({ q: 'pérez' })).toHaveLength(2);
      expect(await ids({ q: segunda.datos.numero })).toHaveLength(2);
      expect(await ids({ q: '00001-00000002' })).toEqual([segunda.datos.comprobantes[0].id]);
      expect(await ids({ hasta: '2020-01-01T00:00:00-03:00' })).toEqual([]);
    });

    it('requiere el permiso de leer ventas', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar'] });
      const vendedora = await iniciarSesion(contexto.app, 'vendedora');
      await request(contexto.app).get(RUTA).set('Cookie', vendedora).expect(403);
    });
  });
});
