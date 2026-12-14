import forge from 'node-forge';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import { AccesoArca } from '../src/modules/arca/acceso-arca.entity';
import { ArcaNoDisponible, type SolicitudAutorizacion } from '../src/modules/arca/arca';
import { arcaSimulado, reiniciarArcaSimulado } from '../src/modules/arca/arca-simulado';
import { arcaWs } from '../src/modules/arca/arca-ws';
import { codigoDeAlicuota, codigoDeComprobante, documentoDelReceptor } from '../src/modules/arca/codigos';
import { direccionDelQr } from '../src/modules/arca/qr';
import { cuitDelCertificado, firmarCms, olvidarAcceso, pedidoDeAcceso } from '../src/modules/arca/wsaa';
import { detalleDe, resultadoDe } from '../src/modules/arca/wsfe';
import { Comprobante, LetraComprobante, TipoComprobante } from '../src/modules/comprobantes/comprobante.entity';
import { comprobantesService } from '../src/modules/comprobantes/comprobantes.service';
import { CondicionIva } from '../src/shared/condicion-iva';
import { diaEnArgentina } from '../src/shared/fecha';
import { TipoDocumento } from '../src/shared/tipo-documento';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { textoDelPdf, tieneImagen } from './apoyo/pdf';
import { DATOS_DE_FACTURA, cambiarFiscales, prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

const RUTA = '/api/comprobantes';

const SOLICITUD: SolicitudAutorizacion = {
  cuitEmisor: '30712345671',
  puntoVenta: 1,
  tipo: TipoComprobante.FACTURA,
  letra: LetraComprobante.B,
  numero: 12,
  fecha: '2026-12-08',
  importeNeto: 743802,
  importeExento: 0,
  importeIva: 156198,
  importeTotal: 900000,
  alicuotas: [{ alicuota: 21, base: 743802, iva: 156198 }],
  receptor: { cuit: null, tipoDocumento: null, numeroDocumento: null, condicionIva: CondicionIva.CONSUMIDOR_FINAL },
  asociado: null,
};

describe('Códigos de ARCA', () => {
  it('cada tipo y letra de comprobante tiene su código; el ticket no lo tiene', () => {
    expect(codigoDeComprobante(TipoComprobante.FACTURA, LetraComprobante.A)).toBe(1);
    expect(codigoDeComprobante(TipoComprobante.NOTA_CREDITO, LetraComprobante.A)).toBe(3);
    expect(codigoDeComprobante(TipoComprobante.FACTURA, LetraComprobante.B)).toBe(6);
    expect(codigoDeComprobante(TipoComprobante.NOTA_CREDITO, LetraComprobante.B)).toBe(8);
    expect(codigoDeComprobante(TipoComprobante.FACTURA, LetraComprobante.C)).toBe(11);
    expect(codigoDeComprobante(TipoComprobante.NOTA_CREDITO, LetraComprobante.C)).toBe(13);
    expect(codigoDeComprobante(TipoComprobante.TICKET, LetraComprobante.NO_APLICA)).toBeNull();
  });

  it('el receptor se identifica con su CUIT, con su documento o como consumidor final sin identificar', () => {
    const sinDatos = { cuit: null, tipoDocumento: null, numeroDocumento: null };
    expect(documentoDelReceptor({ ...sinDatos, cuit: '20123456786' })).toEqual({ tipo: 80, numero: '20123456786' });
    expect(documentoDelReceptor({ ...sinDatos, tipoDocumento: TipoDocumento.DNI, numeroDocumento: '30.123.456' })).toEqual({
      tipo: 96,
      numero: '30123456',
    });
    expect(documentoDelReceptor(sinDatos)).toEqual({ tipo: 99, numero: '0' });
  });

  it('las alícuotas de IVA admitidas tienen su código', () => {
    expect(codigoDeAlicuota(21)).toBe(5);
    expect(codigoDeAlicuota(10.5)).toBe(4);
    expect(codigoDeAlicuota(0)).toBe(3);
    expect(codigoDeAlicuota(19)).toBeNull();
  });

  it('el código QR lleva a ARCA con los datos del comprobante', () => {
    const direccion = direccionDelQr({
      fecha: '2026-12-08',
      cuitEmisor: '30712345671',
      puntoVenta: 1,
      tipo: 6,
      numero: 12,
      importeTotal: 900050,
      documento: { tipo: 99, numero: '0' },
      codigoAutorizacion: '76491234567890',
    });
    expect(direccion.startsWith('https://www.afip.gob.ar/fe/qr/?p=')).toBe(true);
    const datos = JSON.parse(Buffer.from(direccion.split('?p=')[1]!, 'base64').toString('utf8'));
    expect(datos).toEqual({
      ver: 1,
      fecha: '2026-12-08',
      cuit: 30712345671,
      ptoVta: 1,
      tipoCmp: 6,
      nroCmp: 12,
      importe: 9000.5,
      moneda: 'PES',
      ctz: 1,
      tipoDocRec: 99,
      nroDocRec: 0,
      tipoCodAut: 'E',
      codAut: 76491234567890,
    });
  });
});

describe('Servicios web de ARCA', () => {
  it('el pedido de acceso indica el servicio y un período de validez alrededor del momento del pedido', () => {
    const pedido = pedidoDeAcceso('wsfe', new Date('2026-12-08T15:00:00Z'));
    expect(pedido).toContain('<service>wsfe</service>');
    expect(pedido).toContain('<generationTime>2026-12-08T11:50:00-03:00</generationTime>');
    expect(pedido).toContain('<expirationTime>2026-12-08T12:10:00-03:00</expirationTime>');
  });

  it('firma el pedido de acceso en formato CMS, con el contenido y el certificado incluidos', async () => {
    const claves = forge.pki.rsa.generateKeyPair({ bits: 2048 });
    const certificado = forge.pki.createCertificate();
    certificado.publicKey = claves.publicKey;
    certificado.serialNumber = '01';
    certificado.validity.notBefore = new Date(Date.now() - 60_000);
    certificado.validity.notAfter = new Date(Date.now() + 3_600_000);
    const sujeto = [{ name: 'commonName', value: 'Bazar de prueba' }];
    certificado.setSubject(sujeto);
    certificado.setIssuer(sujeto);
    certificado.sign(claves.privateKey, forge.md.sha256.create());

    const pedido = pedidoDeAcceso('wsfe');
    const cms = await firmarCms(pedido, forge.pki.certificateToPem(certificado), forge.pki.privateKeyToPem(claves.privateKey));

    const der = Buffer.from(cms, 'base64');
    expect(der.includes(Buffer.from(pedido, 'utf8'))).toBe(true);
    const mensaje = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(forge.util.createBuffer(der.toString('binary')))) as unknown as {
      certificates: forge.pki.Certificate[];
      rawCapture: { authenticatedAttributes: forge.asn1.Asn1[]; signature: string };
    };
    expect(mensaje.certificates[0]!.subject.getField('CN').value).toBe('Bazar de prueba');
    // La firma cubre los atributos autenticados, que incluyen el resumen del contenido
    const atributos = forge.asn1.create(
      forge.asn1.Class.UNIVERSAL,
      forge.asn1.Type.SET,
      true,
      mensaje.rawCapture.authenticatedAttributes,
    );
    const resumen = forge.md.sha256.create().update(forge.asn1.toDer(atributos).getBytes());
    expect(claves.publicKey.verify(resumen.digest().getBytes(), mensaje.rawCapture.signature)).toBe(true);
  });

  it('arma el detalle de una factura B con sus importes, su receptor y su IVA', () => {
    const detalle = detalleDe(SOLICITUD);
    expect(detalle).toContain('<DocTipo>99</DocTipo><DocNro>0</DocNro>');
    expect(detalle).toContain('<CbteDesde>12</CbteDesde><CbteHasta>12</CbteHasta><CbteFch>20261208</CbteFch>');
    expect(detalle).toContain('<ImpTotal>9000.00</ImpTotal><ImpTotConc>0.00</ImpTotConc><ImpNeto>7438.02</ImpNeto>');
    expect(detalle).toContain('<ImpIVA>1561.98</ImpIVA>');
    expect(detalle).toContain('<CondicionIVAReceptorId>5</CondicionIVAReceptorId>');
    expect(detalle).toContain('<Iva><AlicIva><Id>5</Id><BaseImp>7438.02</BaseImp><Importe>1561.98</Importe></AlicIva></Iva>');
    expect(detalle).not.toContain('CbtesAsoc');
  });

  it('la nota de crédito informa su comprobante asociado y la factura C no discrimina el IVA', () => {
    const nota = detalleDe({
      ...SOLICITUD,
      tipo: TipoComprobante.NOTA_CREDITO,
      asociado: { tipo: TipoComprobante.FACTURA, letra: LetraComprobante.B, puntoVenta: 1, numero: 12, fecha: '2026-12-01' },
    });
    expect(nota).toContain(
      '<CbtesAsoc><CbteAsoc><Tipo>6</Tipo><PtoVta>1</PtoVta><Nro>12</Nro><Cuit>30712345671</Cuit><CbteFch>20261201</CbteFch>',
    );

    const facturaC = detalleDe({ ...SOLICITUD, letra: LetraComprobante.C, importeNeto: 0, importeIva: 0, alicuotas: [] });
    expect(facturaC).toContain('<ImpNeto>9000.00</ImpNeto><ImpOpEx>0.00</ImpOpEx><ImpTrib>0.00</ImpTrib><ImpIVA>0.00</ImpIVA>');
    expect(facturaC).not.toContain('<Iva>');
  });

  it('interpreta la respuesta aprobada, la rechazada con sus observaciones y la que solo informa errores', () => {
    const aprobada =
      '<FECAESolicitarResult><FeCabResp><Resultado>A</Resultado></FeCabResp><FeDetResp><FECAEDetResponse>' +
      '<Resultado>A</Resultado><CAE>76491234567890</CAE><CAEFchVto>20261218</CAEFchVto></FECAEDetResponse></FeDetResp>' +
      '</FECAESolicitarResult>';
    expect(resultadoDe(aprobada)).toEqual({ aprobado: true, codigo: '76491234567890', vencimiento: '2026-12-18' });

    const rechazada =
      '<FECAESolicitarResult><FeCabResp><Resultado>R</Resultado></FeCabResp><FeDetResp><FECAEDetResponse>' +
      '<Resultado>R</Resultado><CAE></CAE><Observaciones><Obs><Code>10015</Code><Msg>El campo DocNro es inv&#225;lido</Msg>' +
      '</Obs></Observaciones></FECAEDetResponse></FeDetResp></FECAESolicitarResult>';
    expect(resultadoDe(rechazada)).toEqual({ aprobado: false, motivo: '10015: El campo DocNro es inválido' });

    const conErrores = '<FECAESolicitarResult><Errors><Err><Code>501</Code><Msg>Error interno</Msg></Err></Errors></FECAESolicitarResult>';
    expect(() => resultadoDe(conErrores)).toThrow('501: Error interno');
  });
});

describe('Autorización de comprobantes ante ARCA', () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;

  beforeEach(async () => {
    reiniciarArcaSimulado();
    e = await prepararEscenarioDeVentas(contexto);
  });
  afterEach(() => vi.restoreAllMocks());

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', e.cookie);
  /** Venta de una unidad por el precio indicado: el simulador decide por los centavos de su importe. */
  const venta = async (precioUnitario = 4500) => {
    const { body } = await e.registrar({ lineas: [{ varianteId: e.variantes[0], cantidad: 1, precioUnitario }] }).expect(201);
    return body.datos as { id: number; numero: string };
  };
  const facturar = (ventaId: number) => con(request(contexto.app).post(`${RUTA}/facturar`)).send({ ventaId });
  const autorizar = (id: number, cookie = e.cookie) => request(contexto.app).post(`${RUTA}/${id}/autorizar`).set('Cookie', cookie);
  const comprobante = (id: number) => contexto.orm.em.fork().findOneOrFail(Comprobante, { id });
  const archivo = (id: number) =>
    con(request(contexto.app).get(`${RUTA}/${id}/archivo`))
      .buffer(true)
      .parse((respuesta, listo) => {
        const partes: Buffer[] = [];
        respuesta.on('data', (parte: Buffer) => partes.push(parte));
        respuesta.on('end', () => listo(null, Buffer.concat(partes)));
      });

  it('RNS-CMP-06: ARCA recibe la factura con su numeración, sus importes y su IVA por alícuota', async () => {
    const solicitudes = vi.spyOn(arcaSimulado, 'autorizar');
    const { body } = await facturar((await venta()).id).expect(201);

    expect(body.datos).toMatchObject({ tipoAutorizacion: 'CAE', codigoAutorizacion: expect.stringMatching(/^9\d{13}$/) });
    expect(solicitudes).toHaveBeenCalledTimes(1);
    expect(solicitudes.mock.calls[0]![0]).toMatchObject({
      cuitEmisor: '30712345671',
      puntoVenta: 1,
      tipo: 'FACTURA',
      letra: 'B',
      numero: 1,
      fecha: diaEnArgentina(),
      importeTotal: 450000,
      importeNeto: 371901,
      importeIva: 78099,
      alicuotas: [{ alicuota: 21, base: 371901, iva: 78099 }],
      receptor: { cuit: null, condicionIva: 'CONSUMIDOR_FINAL' },
      asociado: null,
    });
  });

  it('si ARCA rechaza la factura, no se emite y la venta sigue sin facturar', async () => {
    const rechazada = await venta(4500.97);
    const { body } = await facturar(rechazada.id).expect(409);
    expect(body).toMatchObject({ code: 'COMPROBANTE_AUTORIZACION_RECHAZADA', detalle: expect.stringContaining(',97') });

    const { body: consulta } = await e.obtener(rechazada.id).expect(200);
    expect(consulta.datos.estadoFacturacion).not.toBe('FACTURADA');
    expect(await contexto.orm.em.fork().count(Comprobante, { tipo: TipoComprobante.FACTURA })).toBe(0);
    // RNS-CMP-07: el número no se consumió
    const { body: siguiente } = await facturar((await venta()).id).expect(201);
    expect(siguiente.datos).toMatchObject({ numero: 1, tipoAutorizacion: 'CAE' });
  });

  it('si ARCA no responde, la factura queda pendiente y el reintento la autoriza', async () => {
    const { body } = await facturar((await venta(4500.98)).id).expect(201);
    expect(body.datos).toMatchObject({ tipoAutorizacion: 'SIN_AUTORIZACION', codigoAutorizacion: null });

    const { body: autorizada } = await autorizar(body.datos.id).expect(200);
    expect(autorizada.datos).toMatchObject({
      id: body.datos.id,
      tipoAutorizacion: 'CAE',
      codigoAutorizacion: expect.stringMatching(/^\d{14}$/),
      motivoRechazoAutorizacion: null,
    });
  });

  it('si ARCA sigue sin responder, el reintento responde 503 y el comprobante sigue pendiente', async () => {
    vi.spyOn(arcaSimulado, 'autorizar').mockRejectedValue(new ArcaNoDisponible('Sin respuesta.'));
    const { body } = await facturar((await venta()).id).expect(201);
    const respuesta = await autorizar(body.datos.id).expect(503);
    expect(respuesta.body.code).toBe('COMPROBANTE_ARCA_NO_DISPONIBLE');
    expect((await comprobante(body.datos.id)).tipoAutorizacion).toBe('SIN_AUTORIZACION');
  });

  it('RNS-CMP-07: con un comprobante pendiente, los siguientes esperan y se autorizan en el orden de su numeración', async () => {
    const { body: primera } = await facturar((await venta(4500.98)).id).expect(201);
    const solicitudes = vi.spyOn(arcaSimulado, 'autorizar');
    const { body: segunda } = await facturar((await venta()).id).expect(201);
    // No se presenta a ARCA mientras la anterior siga pendiente
    expect(segunda.datos).toMatchObject({ numero: 2, tipoAutorizacion: 'SIN_AUTORIZACION' });
    expect(solicitudes).not.toHaveBeenCalled();

    await autorizar(segunda.datos.id).expect(200);
    expect(solicitudes.mock.calls.map(([solicitud]) => solicitud.numero)).toEqual([1, 2]);
    expect((await comprobante(primera.datos.id)).tipoAutorizacion).toBe('CAE');
    expect((await comprobante(segunda.datos.id)).tipoAutorizacion).toBe('CAE');
  });

  it('RNS-CMP-02: la nota de una factura pendiente espera y se autoriza después de su factura', async () => {
    const solicitudes = vi.spyOn(arcaSimulado, 'autorizar').mockRejectedValueOnce(new ArcaNoDisponible('Sin respuesta.'));
    const vendida = await venta();
    const { body: factura } = await facturar(vendida.id).expect(201);
    const nota = await contexto.enContexto(() => comprobantesService.emitirNotaDeCredito(vendida.id));
    expect(nota.tipoAutorizacion).toBe('SIN_AUTORIZACION');
    // La nota no se presenta a ARCA mientras su factura siga pendiente
    expect(solicitudes).toHaveBeenCalledTimes(1);

    solicitudes.mockClear();
    await autorizar(nota.id).expect(200);
    expect(solicitudes.mock.calls.map(([solicitud]) => solicitud.tipo)).toEqual(['FACTURA', 'NOTA_CREDITO']);
    expect(solicitudes.mock.calls[1]![0].asociado).toMatchObject({ tipo: 'FACTURA', letra: 'B', puntoVenta: 1, numero: 1 });
    expect((await comprobante(factura.datos.id)).tipoAutorizacion).toBe('CAE');
    expect((await comprobante(nota.id)).tipoAutorizacion).toBe('CAE');
  });

  it('RNS-CMP-02: la nota de crédito parcial informa la parte de cada alícuota que acredita', async () => {
    const vendida = await venta();
    await facturar(vendida.id).expect(201);
    const solicitudes = vi.spyOn(arcaSimulado, 'autorizar');
    const nota = await contexto.enContexto(() => comprobantesService.emitirNotaDeCredito(vendida.id, 100_000));

    expect(nota.tipoAutorizacion).toBe('CAE');
    const solicitud = solicitudes.mock.calls[0]![0];
    expect(solicitud).toMatchObject({ tipo: 'NOTA_CREDITO', numero: 1, importeTotal: 100_000 });
    expect(solicitud.alicuotas).toEqual([{ alicuota: 21, base: nota.importeNeto, iva: nota.importeIva }]);
  });

  it('un rechazo en el reintento queda en el comprobante hasta que ARCA lo autoriza', async () => {
    const solicitudes = vi.spyOn(arcaSimulado, 'autorizar').mockRejectedValueOnce(new ArcaNoDisponible('Sin respuesta.'));
    const { body } = await facturar((await venta()).id).expect(201);

    solicitudes.mockResolvedValueOnce({ aprobado: false, motivo: '10015: El campo DocNro es inválido' });
    const rechazo = await autorizar(body.datos.id).expect(409);
    expect(rechazo.body).toMatchObject({
      code: 'COMPROBANTE_AUTORIZACION_RECHAZADA',
      detalle: '10015: El campo DocNro es inválido',
    });
    expect(await comprobante(body.datos.id)).toMatchObject({
      tipoAutorizacion: 'SIN_AUTORIZACION',
      motivoRechazoAutorizacion: '10015: El campo DocNro es inválido',
    });

    const { body: autorizada } = await autorizar(body.datos.id).expect(200);
    expect(autorizada.datos).toMatchObject({ tipoAutorizacion: 'CAE', motivoRechazoAutorizacion: null });
  });

  it('el detalle de la venta informa el motivo del rechazo y, una vez autorizada la factura, su código', async () => {
    const solicitudes = vi.spyOn(arcaSimulado, 'autorizar').mockRejectedValueOnce(new ArcaNoDisponible('Sin respuesta.'));
    const { id: ventaId } = await venta();
    const { body } = await facturar(ventaId).expect(201);
    const facturaDeLaVenta = async () => {
      const consulta = await con(request(contexto.app).get(`/api/ventas/${ventaId}`)).expect(200);
      return consulta.body.datos.comprobantes.find((c: { id: number }) => c.id === body.datos.id);
    };
    expect(await facturaDeLaVenta()).toMatchObject({
      tipoAutorizacion: 'SIN_AUTORIZACION',
      codigoAutorizacion: null,
      motivoRechazoAutorizacion: null,
    });

    solicitudes.mockResolvedValueOnce({ aprobado: false, motivo: '10015: El campo DocNro es inválido' });
    await autorizar(body.datos.id).expect(409);
    expect(await facturaDeLaVenta()).toMatchObject({
      tipoAutorizacion: 'SIN_AUTORIZACION',
      motivoRechazoAutorizacion: '10015: El campo DocNro es inválido',
    });

    await autorizar(body.datos.id).expect(200);
    expect(await facturaDeLaVenta()).toMatchObject({
      tipoAutorizacion: 'CAE',
      codigoAutorizacion: expect.stringMatching(/^\d{14}$/),
      motivoRechazoAutorizacion: null,
    });
  });

  it('el comprobante que se autoriza un día posterior toma ese día como fecha de emisión', async () => {
    const solicitudes = vi.spyOn(arcaSimulado, 'autorizar').mockRejectedValueOnce(new ArcaNoDisponible('Sin respuesta.'));
    const { body } = await facturar((await venta()).id).expect(201);
    const haceTresDias = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await contexto.orm.em.fork().nativeUpdate(Comprobante, { id: body.datos.id }, { fechaEmision: haceTresDias });

    await autorizar(body.datos.id).expect(200);
    expect(solicitudes.mock.calls.at(-1)![0].fecha).toBe(diaEnArgentina());
    expect(diaEnArgentina((await comprobante(body.datos.id)).fechaEmision)).toBe(diaEnArgentina());
  });

  it('el ticket no requiere autorización y un comprobante autorizado se devuelve sin presentarlo de nuevo', async () => {
    const vendida = await venta();
    const { body: consulta } = await e.obtener(vendida.id).expect(200);
    const ticket = await autorizar(consulta.datos.comprobantes[0].id).expect(409);
    expect(ticket.body.code).toBe('COMPROBANTE_NO_REQUIERE_AUTORIZACION');

    const { body: factura } = await facturar(vendida.id).expect(201);
    const solicitudes = vi.spyOn(arcaSimulado, 'autorizar');
    const { body } = await autorizar(factura.datos.id).expect(200);
    expect(body.datos.codigoAutorizacion).toBe(factura.datos.codigoAutorizacion);
    expect(solicitudes).not.toHaveBeenCalled();
    await autorizar(999_999).expect(404);
  });

  it('requiere el permiso de registrar ventas', async () => {
    const { body } = await facturar((await venta(4500.98)).id).expect(201);
    await crearUsuario(contexto.orm, { nombreUsuario: 'administrativo', permisos: ['ventas:leer'] });
    await autorizar(body.datos.id, await iniciarSesion(contexto.app, 'administrativo')).expect(403);
  });

  it('el PDF de la factura pendiente lo indica y, una vez autorizada, se genera de nuevo con su CAE y su código QR', async () => {
    await cambiarFiscales(contexto, DATOS_DE_FACTURA);
    const { body } = await facturar((await venta(4500.98)).id).expect(201);
    const pendiente = await archivo(body.datos.id).expect(200);
    expect(pendiente.headers['cache-control']).toBe('no-store');
    expect(textoDelPdf(pendiente.body as Buffer)).toContain('Comprobante pendiente de autorización de ARCA');
    expect(tieneImagen(pendiente.body as Buffer)).toBe(false);

    const { body: autorizada } = await autorizar(body.datos.id).expect(200);
    const definitivo = await archivo(body.datos.id).expect(200);
    expect(definitivo.headers['cache-control']).toBe('private, no-cache');
    const texto = textoDelPdf(definitivo.body as Buffer);
    expect(texto).toContain(`CAE N.º ${autorizada.datos.codigoAutorizacion}`);
    expect(texto).toContain('Fecha de vencimiento del CAE');
    // El simulador y la homologación de ARCA otorgan códigos sin validez fiscal
    expect(texto).toContain('Autorización de prueba. Sin validez fiscal.');
    expect(tieneImagen(definitivo.body as Buffer)).toBe(true);
  });

  describe('Rechazo al emitir y anulación de un comprobante pendiente', () => {
    const anular = (id: number, cookie = e.cookie) => request(contexto.app).delete(`${RUTA}/${id}`).set('Cookie', cookie);
    const emitirNota = (ventaId: number) => con(request(contexto.app).post(`${RUTA}/nota-cancelacion`)).send({ ventaId });
    const sinRespuesta = () => new ArcaNoDisponible('Sin respuesta.');
    /** Factura que quedó pendiente porque ARCA no respondió al emitirla. */
    const facturaPendiente = async (ventaId?: number) => {
      vi.spyOn(arcaSimulado, 'autorizar').mockRejectedValueOnce(sinRespuesta());
      const { body } = await facturar(ventaId ?? (await venta()).id).expect(201);
      expect(body.datos.tipoAutorizacion).toBe('SIN_AUTORIZACION');
      return body.datos as { id: number; numero: number };
    };

    it('la venta conserva el motivo del rechazo al emitir su factura hasta que se factura', async () => {
      const { id: ventaId } = await venta();
      vi.spyOn(arcaSimulado, 'autorizar').mockResolvedValueOnce({ aprobado: false, motivo: '10015: El campo DocNro es inválido' });
      await facturar(ventaId).expect(409);
      const { body: rechazada } = await e.obtener(ventaId).expect(200);
      expect(rechazada.datos).toMatchObject({
        estadoFacturacion: 'PENDIENTE_FACTURACION',
        motivoRechazoFactura: '10015: El campo DocNro es inválido',
      });

      // Se reintenta con los mismos datos de la venta, sin registrarla de nuevo
      await facturar(ventaId).expect(201);
      const { body: facturada } = await e.obtener(ventaId).expect(200);
      expect(facturada.datos).toMatchObject({ estadoFacturacion: 'FACTURADA', motivoRechazoFactura: null });
    });

    it('anula una factura pendiente: se elimina, la venta vuelve a pendiente de facturación y admite otra', async () => {
      const { id: ventaId } = await venta();
      const pendiente = await facturaPendiente(ventaId);

      const { body } = await anular(pendiente.id).expect(200);
      expect(body.datos).toEqual({ baja: 'fisica' });
      expect(await contexto.orm.em.fork().count(Comprobante, { tipo: TipoComprobante.FACTURA })).toBe(0);
      const { body: consulta } = await e.obtener(ventaId).expect(200);
      expect(consulta.datos.estadoFacturacion).toBe('PENDIENTE_FACTURACION');

      // RNS-CMP-07: el número anulado se asigna a la factura siguiente
      const { body: nueva } = await facturar(ventaId).expect(201);
      expect(nueva.datos).toMatchObject({ numero: pendiente.numero, tipoAutorizacion: 'CAE' });
    });

    it('RNS-CMP-07: al anular, los pendientes posteriores de su numeración toman el número anterior', async () => {
      const primera = await facturaPendiente();
      const { body: segunda } = await facturar((await venta()).id).expect(201);
      const { body: tercera } = await facturar((await venta()).id).expect(201);
      expect([segunda.datos.numero, tercera.datos.numero]).toEqual([2, 3]);

      await anular(primera.id).expect(200);
      expect((await comprobante(segunda.datos.id)).numero).toBe(1);
      expect((await comprobante(tercera.datos.id)).numero).toBe(2);

      const solicitudes = vi.spyOn(arcaSimulado, 'autorizar');
      solicitudes.mockClear();
      await autorizar(tercera.datos.id).expect(200);
      expect(solicitudes.mock.calls.map(([solicitud]) => solicitud.numero)).toEqual([1, 2]);
    });

    it('si ARCA ya había autorizado el comprobante, registra su CAE y no lo anula', async () => {
      const pendiente = await facturaPendiente();
      vi.spyOn(arcaSimulado, 'consultar').mockResolvedValueOnce({
        codigo: '76491234567890',
        vencimiento: '2026-12-18',
        importeTotal: 450000,
        documento: '0',
      });

      const { body } = await anular(pendiente.id).expect(409);
      expect(body.code).toBe('COMPROBANTE_YA_AUTORIZADO');
      expect(await comprobante(pendiente.id)).toMatchObject({ tipoAutorizacion: 'CAE', codigoAutorizacion: '76491234567890' });
    });

    it('no anula si ARCA tiene otro comprobante con ese número o si no responde la consulta', async () => {
      const pendiente = await facturaPendiente();
      const consultas = vi.spyOn(arcaSimulado, 'consultar');

      consultas.mockResolvedValueOnce({ codigo: '76491234567890', vencimiento: '2026-12-18', importeTotal: 1, documento: '0' });
      expect((await anular(pendiente.id).expect(409)).body.code).toBe('COMPROBANTE_NUMERO_EN_CONFLICTO');

      consultas.mockRejectedValueOnce(new Error('Sin conexión.'));
      expect((await anular(pendiente.id).expect(503)).body.code).toBe('COMPROBANTE_CONSULTA_NO_DISPONIBLE');
      expect((await comprobante(pendiente.id)).tipoAutorizacion).toBe('SIN_AUTORIZACION');
    });

    it('no anula un comprobante autorizado ni un ticket, y una factura con notas espera a que se anulen', async () => {
      const vendida = await venta();
      const { body: consulta } = await e.obtener(vendida.id).expect(200);
      expect((await anular(consulta.datos.comprobantes[0].id).expect(409)).body.code).toBe('COMPROBANTE_NO_ANULABLE');
      const { body: autorizada } = await facturar(vendida.id).expect(201);
      expect((await anular(autorizada.datos.id).expect(409)).body.code).toBe('COMPROBANTE_NO_ANULABLE');

      const otra = await venta();
      const pendiente = await facturaPendiente(otra.id);
      const nota = await contexto.enContexto(() => comprobantesService.emitirNotaDeCredito(otra.id));
      expect((await anular(pendiente.id).expect(409)).body.code).toBe('COMPROBANTE_CON_NOTAS');
      await anular(nota.id).expect(200);
      await anular(pendiente.id).expect(200);
    });

    it('anulada la nota de crédito de una venta cancelada, se emite de nuevo por el saldo', async () => {
      const vendida = await venta();
      await facturar(vendida.id).expect(201);
      expect((await emitirNota(vendida.id).expect(409)).body.code).toBe('COMPROBANTE_VENTA_NO_CANCELADA');

      vi.spyOn(arcaSimulado, 'autorizar').mockRejectedValueOnce(sinRespuesta());
      await con(request(contexto.app).post(`/api/ventas/${vendida.id}/cancelar`)).expect(200);
      const nota = await contexto.orm.em.fork().findOneOrFail(Comprobante, { venta: vendida.id, tipo: TipoComprobante.NOTA_CREDITO });
      expect(nota.tipoAutorizacion).toBe('SIN_AUTORIZACION');

      await anular(nota.id).expect(200);
      const { body: consulta } = await e.obtener(vendida.id).expect(200);
      expect(consulta.datos).toMatchObject({ estado: 'CANCELADA', estadoFacturacion: 'FACTURADA' });

      const { body } = await emitirNota(vendida.id).expect(201);
      expect(body.datos).toMatchObject({ tipo: 'NOTA_CREDITO', letra: 'B', numero: 1, tipoAutorizacion: 'CAE', importeTotal: 4500 });
      expect((await emitirNota(vendida.id).expect(409)).body.code).toBe('COMPROBANTE_SIN_SALDO');
    });

    it('anular y emitir de nuevo la nota requieren el permiso de cancelar ventas', async () => {
      const pendiente = await facturaPendiente();
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:registrar', 'ventas:leer'] });
      const cookie = await iniciarSesion(contexto.app, 'vendedor');
      await anular(pendiente.id, cookie).expect(403);
      await request(contexto.app).post(`${RUTA}/nota-cancelacion`).set('Cookie', cookie).send({ ventaId: 1 }).expect(403);
    });
  });

  it('RNS-VENTA-16: la cancelación de una venta facturada autoriza su nota de crédito', async () => {
    const vendida = await venta();
    await facturar(vendida.id).expect(201);
    await con(request(contexto.app).post(`/api/ventas/${vendida.id}/cancelar`)).expect(200);
    const nota = await contexto.orm.em.fork().findOneOrFail(Comprobante, { venta: vendida.id, tipo: TipoComprobante.NOTA_CREDITO });
    expect(nota).toMatchObject({ letra: 'B', tipoAutorizacion: 'CAE' });
  });
});

describe('Cliente de los servicios web de ARCA', () => {
  const contexto = usarContextoDePrueba();
  const CUIT = SOLICITUD.cuitEmisor;
  const configuracionOriginal = { certificado: env.ARCA_CERTIFICADO, clave: env.ARCA_CLAVE_PRIVADA };
  let certificadoPem = '';
  let llamadasAlAcceso = 0;
  let respuestasDeFacturacion: string[] = [];

  /** Certificado de prueba con el CUIT en su sujeto, como los que emite ARCA. */
  const crearCertificado = (cuit: string) => {
    const claves = forge.pki.rsa.generateKeyPair({ bits: 1024 });
    const certificado = forge.pki.createCertificate();
    certificado.publicKey = claves.publicKey;
    certificado.serialNumber = '01';
    certificado.validity.notBefore = new Date(Date.now() - 60_000);
    certificado.validity.notAfter = new Date(Date.now() + 3_600_000);
    const sujeto = [
      { name: 'commonName', value: 'erpchampagne' },
      { type: '2.5.4.5', value: `CUIT ${cuit}` },
    ];
    certificado.setSubject(sujeto);
    certificado.setIssuer(sujeto);
    certificado.sign(claves.privateKey, forge.md.sha256.create());
    return { certificado: forge.pki.certificateToPem(certificado), clave: forge.pki.privateKeyToPem(claves.privateKey) };
  };

  const sobre = (cuerpo: string) =>
    `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${cuerpo}</soap:Body></soap:Envelope>`;
  const ticket = () =>
    sobre(
      '<loginCmsResponse><loginCmsReturn>' +
        `&lt;loginTicketResponse&gt;&lt;header&gt;&lt;expirationTime&gt;${new Date(Date.now() + 12 * 3_600_000).toISOString()}` +
        '&lt;/expirationTime&gt;&lt;/header&gt;&lt;credentials&gt;&lt;token&gt;TOKEN&lt;/token&gt;&lt;sign&gt;FIRMA&lt;/sign&gt;' +
        '&lt;/credentials&gt;&lt;/loginTicketResponse&gt;</loginCmsReturn></loginCmsResponse>',
    );
  const ultimoConError = (mensaje: string) =>
    sobre(
      '<FECompUltimoAutorizadoResponse><FECompUltimoAutorizadoResult><CbteNro>0</CbteNro>' +
        `<Errors><Err><Code>600</Code><Msg>${mensaje}</Msg></Err></Errors></FECompUltimoAutorizadoResult></FECompUltimoAutorizadoResponse>`,
    );
  const ultimo = (numero: number) =>
    sobre(
      `<FECompUltimoAutorizadoResponse><FECompUltimoAutorizadoResult><CbteNro>${numero}</CbteNro>` +
        '</FECompUltimoAutorizadoResult></FECompUltimoAutorizadoResponse>',
    );
  const caeAprobado = sobre(
    '<FECAESolicitarResponse><FECAESolicitarResult><FeCabResp><Resultado>A</Resultado></FeCabResp><FeDetResp>' +
      '<FECAEDetResponse><Resultado>A</Resultado><CAE>76491234567890</CAE><CAEFchVto>20261218</CAEFchVto>' +
      '</FECAEDetResponse></FeDetResp></FECAESolicitarResult></FECAESolicitarResponse>',
  );

  const usarCertificado = (pem: { certificado: string; clave: string }) => {
    env.ARCA_CERTIFICADO = Buffer.from(pem.certificado).toString('base64');
    env.ARCA_CLAVE_PRIVADA = Buffer.from(pem.clave).toString('base64');
  };
  const autorizar = (solicitud: SolicitudAutorizacion = SOLICITUD) =>
    contexto.enContexto(async () => {
      await olvidarAcceso('wsfe');
      llamadasAlAcceso = 0;
      return arcaWs.autorizar(solicitud);
    });
  const credencialesGuardadas = () => contexto.orm.em.fork().count(AccesoArca, { servicio: 'wsfe' });

  beforeAll(() => {
    const pem = crearCertificado(CUIT);
    certificadoPem = pem.certificado;
    usarCertificado(pem);
  });
  beforeEach(() => {
    respuestasDeFacturacion = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (direccion) => {
      if (String(direccion).includes('wsaa')) {
        llamadasAlAcceso += 1;
        return new Response(ticket(), { status: 200 });
      }
      return new Response(respuestasDeFacturacion.shift() ?? '', { status: 200 });
    });
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => {
    env.ARCA_CERTIFICADO = configuracionOriginal.certificado;
    env.ARCA_CLAVE_PRIVADA = configuracionOriginal.clave;
  });

  it('consulta el comprobante que ARCA tiene autorizado con una numeración', async () => {
    const consultar = () =>
      contexto.enContexto(async () => {
        await olvidarAcceso('wsfe');
        return arcaWs.consultar(SOLICITUD);
      });
    respuestasDeFacturacion = [
      sobre(
        '<FECompConsultarResponse><FECompConsultarResult><ResultGet><CodAutorizacion>76491234567890</CodAutorizacion>' +
          '<FchVto>20261218</FchVto><ImpTotal>9000</ImpTotal><DocNro>0</DocNro></ResultGet>' +
          '</FECompConsultarResult></FECompConsultarResponse>',
      ),
    ];
    expect(await consultar()).toEqual({ codigo: '76491234567890', vencimiento: '2026-12-18', importeTotal: 900000, documento: '0' });

    respuestasDeFacturacion = [
      sobre(
        '<FECompConsultarResponse><FECompConsultarResult><Errors><Err><Code>602</Code><Msg>Sin resultados</Msg></Err>' +
          '</Errors></FECompConsultarResult></FECompConsultarResponse>',
      ),
    ];
    expect(await consultar()).toBeNull();

    // Un certificado que no puede facturar con el CUIT del comprobante no pudo autorizarlo
    respuestasDeFacturacion = [
      sobre(
        '<FECompConsultarResponse><FECompConsultarResult><Errors><Err><Code>600</Code>' +
          `<Msg>ValidacionDeToken: No apareci&#243; CUIT en lista de relaciones: ${CUIT}</Msg></Err></Errors>` +
          '</FECompConsultarResult></FECompConsultarResponse>',
      ),
    ];
    expect(await consultar()).toBeNull();
  });

  it('lee el CUIT que ARCA incluye en el sujeto del certificado', async () => {
    expect(await cuitDelCertificado(certificadoPem)).toBe(CUIT);
    expect(await cuitDelCertificado()).toBe(CUIT);
  });

  it('rechaza el comprobante cuyo CUIT no es el del certificado, sin comunicarse con ARCA', async () => {
    const resultado = await autorizar({ ...SOLICITUD, cuitEmisor: '20443227793' });

    expect(resultado).toEqual({
      aprobado: false,
      motivo:
        'El CUIT del comprobante (20-44322779-3) no coincide con el del certificado de ARCA (30-71234567-1). ' +
        'El CUIT se toma de los datos fiscales.',
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('si ARCA informa que el certificado no puede facturar con el CUIT, lo rechaza y conserva la credencial', async () => {
    respuestasDeFacturacion = [ultimoConError(`ValidacionDeToken: No apareci&#243; CUIT en lista de relaciones: ${CUIT}`)];

    const resultado = await autorizar();

    expect(resultado).toMatchObject({ aprobado: false });
    expect(resultado.aprobado === false && resultado.motivo).toContain('ARCA no autoriza al certificado a facturar con el CUIT 30-71234567-1');
    expect(llamadasAlAcceso).toBe(1);
    expect(await credencialesGuardadas()).toBe(1);
  });

  it('si ARCA deja de aceptar la credencial, pide otra y repite la solicitud una sola vez', async () => {
    respuestasDeFacturacion = [ultimoConError('ValidacionDeToken: Token vencido'), ultimo(11), caeAprobado];

    const resultado = await autorizar();

    expect(resultado).toEqual({ aprobado: true, codigo: '76491234567890', vencimiento: '2026-12-18' });
    expect(llamadasAlAcceso).toBe(2);
  });

  it('si ARCA ya otorgó una credencial que el sistema no conserva, lo informa en el error', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      new Response(
        sobre(
          '<soap:Fault><faultcode>ns1:coe.alreadyAuthenticated</faultcode>' +
            '<faultstring>El CEE ya posee un TA valido para el acceso al WSN solicitado</faultstring></soap:Fault>',
        ),
        { status: 500 },
      ),
    );

    await expect(autorizar()).rejects.toThrow('ARCA ya otorgó a este certificado una credencial vigente que el sistema no conserva');
  });
});
