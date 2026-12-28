import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ComprobanteProveedor } from '../src/modules/comprobantes-proveedor/comprobante-proveedor.entity';
import { DatosFiscales } from '../src/modules/datos-fiscales/datos-fiscales.entity';
import { CondicionTributaria } from '../src/modules/proveedores/proveedor.entity';
import { CondicionIva } from '../src/shared/condicion-iva';
import { estaEnUso } from '../src/shared/db/uso';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { circuito, factura, facturar, importesDe, nota, RUTA_COMPROBANTES, type Circuito } from './apoyo/comprobantes-proveedor';
import { prepararCompras, type Compras, type OrdenDePrueba, type VarianteDePrueba } from './apoyo/compras';
import { usarContextoDePrueba } from './apoyo/contexto';

const PDF = Buffer.from('%PDF-1.7 factura de prueba');

describe('Comprobantes de proveedor', () => {
  const contexto = usarContextoDePrueba();
  let compras: Compras;
  let gerente: string[];
  let c: Circuito;

  beforeEach(async () => {
    compras = await prepararCompras(contexto);
    gerente = await compras.sesion('gerente', [
      'compras:gestionar',
      'recepciones:registrar',
      'recepciones:resolver',
      'compras:registrar-sin-orden',
      'compras:aprobar-tolerancia',
    ]);
    c = circuito(contexto, compras, gerente);
  });

  /** Orden de un bien con 10 unidades a $100. */
  const ordenDeBienes = async (cantidad = 10): Promise<{ orden: OrdenDePrueba; variantes: VarianteDePrueba[] }> => {
    const variantes = await compras.crearProducto('CRI-077');
    return { variantes, orden: await compras.crearOrden([[variantes[0]!, cantidad]]) };
  };
  const contra = (orden: OrdenDePrueba, lineas = [facturar(orden.lineas[0]!)], cambios: object = {}) =>
    factura(compras.proveedorId, lineas, { ordenId: orden.id, ...cambios });
  const cantidadDeComprobantes = () => contexto.orm.em.fork().count(ComprobanteProveedor, {});

  describe('Factura que llega antes que el remito', () => {
    it('consume su orden, copia su condición de pago y no cambia su estado', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const condicionPagoId = await compras.crearCondicion('2 cuotas', {
        cantidadCuotas: 2,
        diasPrimeraCuota: 30,
        diasEntreCuotas: 30,
      });
      const orden = await compras.crearOrden([[ambar!, 10]], compras.proveedorId, { condicionPagoId });
      const { body } = await c
        .registrarFactura(
          contra(orden, undefined, { puntoVenta: 3, numero: 1234, cae: '75123456789012', fechaVencimientoCae: '2030-01-10' }),
        )
        .expect(201);

      expect(body.datos).toMatchObject({
        tipo: 'FACTURA',
        denominacion: 'FA-A 0003-00001234',
        estado: 'PENDIENTE',
        proveedor: 'Cristalería Rigolleau S.A.',
        orden: { id: orden.id, numeroOrden: orden.numeroOrden, estado: 'ENVIADA' },
        consumeOrden: true,
        cae: '75123456789012',
        importeNeto: 1000,
        importeIva: 210,
        importeTotal: 1210,
        importeAcreditable: 1210,
        registrador: 'gerente',
        aprobador: null,
        condicion: { id: condicionPagoId, cantidadCuotas: 2, diasPrimeraCuota: 30, diasEntreCuotas: 30 },
        recepciones: [],
        notasCredito: [],
        tieneArchivo: false,
      });
      expect(body.datos.lineas).toEqual([
        expect.objectContaining({
          lineaOrdenId: orden.lineas[0]!.id,
          cantidad: 10,
          precioUnitario: 100,
          subtotal: 1000,
          precioOrden: 100,
          desvioPrecio: 0,
          imputacion: { facturado: 10, remitos: 0, diferencia: 10, cobertura: 'ESPERA_REMITO' },
        }),
      ]);
      const detalle = await compras.obtenerOrden(orden.id);
      expect(detalle).toMatchObject({
        estado: 'ENVIADA',
        comprobantes: [{ id: body.datos.id, denominacion: 'FA-A 0003-00001234', estado: 'PENDIENTE' }],
      });
      expect(detalle.lineas[0]).toMatchObject({ cantidadConsumida: 10, cantidadFacturada: 10, cantidadPendiente: 10 });
    });

    it('la misma cantidad no se consume dos veces', async () => {
      const { orden } = await ordenDeBienes();
      await c.registrarFactura(contra(orden, [facturar(orden.lineas[0]!, 6)])).expect(201);
      const { body } = await c
        .registrarFactura(contra(orden, [facturar(orden.lineas[0]!, 5)]), compras.compras)
        .expect(409);
      expect(body).toMatchObject({
        code: 'COMPROBANTE_PROVEEDOR_TOLERANCIA_SUPERADA',
        excesos: [{ campo: 'lineas.0.cantidad', maximo: 4, exceso: 1 }],
      });
      await c.registrarFactura(contra(orden, [facturar(orden.lineas[0]!, 4)]), compras.compras).expect(201);
      const { body: consumida } = await c.registrarFactura(contra(orden)).expect(409);
      expect(consumida.campos).toEqual({ ordenId: 'COMPROBANTE_PROVEEDOR_ORDEN_NO_DISPONIBLE' });
    });

    it('la recepción posterior invoca la factura, no consume la orden y actualiza su estado', async () => {
      const { orden } = await ordenDeBienes();
      const { body } = await c.registrarFactura(contra(orden)).expect(201);
      const facturaId = body.datos.id as number;

      const porRecibir = await request(contexto.app)
        .get('/api/recepciones/facturas-por-recibir')
        .set('Cookie', gerente)
        .query({ proveedorId: compras.proveedorId })
        .expect(200);
      expect(porRecibir.body.datos).toEqual([
        {
          id: facturaId,
          denominacion: body.datos.denominacion,
          fechaEmision: diaEnArgentina(),
          ordenId: orden.id,
          numeroOrden: orden.numeroOrden,
          lineas: [
            expect.objectContaining({ lineaOrdenId: orden.lineas[0]!.id, cantidadFacturada: 10, pendiente: 10, porConsumir: 0 }),
          ],
        },
      ]);

      const recepcion = await c.recibir([], [[orden.lineas[0]!, { remito: 6 }]], { facturaIds: [facturaId] });
      expect(recepcion).toMatchObject({
        contraFacturas: true,
        ordenes: [{ id: orden.id, estado: 'PARCIALMENTE_RECIBIDA' }],
        facturas: [{ id: facturaId }],
      });
      const detalle = await compras.obtenerOrden(orden.id);
      expect(detalle.lineas[0]).toMatchObject({ cantidadRecibida: 6, cantidadConsumida: 10, cantidadFacturada: 10 });
      expect(detalle.recepciones).toEqual([
        { id: recepcion.id, numeroRemito: recepcion.numeroRemito, fechaRecepcion: diaEnArgentina() },
      ]);
      const actual = await c.obtener(facturaId);
      expect(actual.recepciones).toEqual([expect.objectContaining({ id: recepcion.id })]);
      expect(actual.lineas[0].imputacion).toEqual({ facturado: 10, remitos: 6, diferencia: 4, cobertura: 'ESPERA_REMITO' });
    });

    it('un remito con más unidades que la factura consume solo la diferencia', async () => {
      const { orden } = await ordenDeBienes(20);
      const { body } = await c.registrarFactura(contra(orden)).expect(201);
      await c.recibir([], [[orden.lineas[0]!, { remito: 12 }]], { facturaIds: [body.datos.id] });
      expect((await compras.obtenerOrden(orden.id)).lineas[0]).toMatchObject({ cantidadConsumida: 12, cantidadRecibida: 12 });
      expect((await c.obtener(body.datos.id)).lineas[0].imputacion).toMatchObject({
        remitos: 12,
        diferencia: -2,
        cobertura: 'ESPERA_FACTURA',
      });
    });

    it('una variante que no figura en la orden supera la tolerancia y se aprueba con un motivo', async () => {
      const { orden, variantes } = await ordenDeBienes();
      const lineas = [
        facturar(orden.lineas[0]!),
        { lineaOrdenId: null, varianteId: variantes[1]!.id, cantidad: 2, precioUnitario: 0 },
      ];
      const { body } = await c.registrarFactura(contra(orden, lineas)).expect(409);
      expect(body).toMatchObject({
        code: 'COMPROBANTE_PROVEEDOR_MOTIVO_APROBACION_REQUERIDO',
        excesos: [{ campo: 'lineas.1.cantidad', maximo: 0, exceso: 2 }],
      });
      const aprobada = await c
        .registrarFactura(contra(orden, lineas, { motivoAprobacion: 'Muestras sin cargo.' }))
        .expect(201);
      expect(aprobada.body.datos).toMatchObject({ aprobador: 'gerente', motivoAprobacion: 'Muestras sin cargo.' });
    });

    it('dos facturas simultáneas no consumen dos veces la misma línea', async () => {
      const { orden } = await ordenDeBienes();
      const respuestas = await Promise.all([
        c.registrarFactura(contra(orden), compras.compras),
        c.registrarFactura(contra(orden), compras.compras),
      ]);
      expect(respuestas.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect((await compras.obtenerOrden(orden.id)).lineas[0].cantidadConsumida).toBe(10);
    });
  });

  describe('Factura que llega después que los remitos', () => {
    it('invoca uno o más remitos, no consume la orden y copia su condición', async () => {
      const { orden } = await ordenDeBienes();
      const primera = await c.recibir([orden], [[orden.lineas[0]!, { remito: 6 }]]);
      const segunda = await c.recibir([orden], [[orden.lineas[0]!, { remito: 4 }]]);

      const precarga = await c.consultar('/remitos-por-facturar', { proveedorId: compras.proveedorId }).expect(200);
      expect(precarga.body.datos).toEqual([
        expect.objectContaining({
          id: primera.id,
          ordenes: [expect.objectContaining({ id: orden.id, cantidadCuotas: 1 })],
          lineas: [
            expect.objectContaining({ lineaOrdenId: orden.lineas[0]!.id, ordenId: orden.id, pendiente: 6, precioUnitario: 100 }),
          ],
        }),
        expect.objectContaining({ id: segunda.id, lineas: [expect.objectContaining({ pendiente: 4 })] }),
      ]);

      const { body } = await c
        .registrarFactura(
          factura(compras.proveedorId, [facturar(orden.lineas[0]!)], { recepcionIds: [primera.id, segunda.id] }),
          compras.compras,
        )
        .expect(201);
      expect(body.datos).toMatchObject({
        consumeOrden: false,
        orden: { id: orden.id },
        condicion: { id: compras.condicionPagoId },
        recepciones: [{ id: primera.id }, { id: segunda.id }],
      });
      expect(body.datos.lineas[0].imputacion).toMatchObject({ remitos: 10, diferencia: 0, cobertura: 'CUBIERTA' });
      expect((await compras.obtenerOrden(orden.id)).lineas[0]).toMatchObject({
        cantidadConsumida: 10,
        cantidadFacturada: 10,
      });
      const despues = await c.consultar('/remitos-por-facturar', { proveedorId: compras.proveedorId }).expect(200);
      expect(despues.body.total).toBe(0);
    });

    it('rechaza una línea que no figura en los remitos, un remito sin líneas y uno ya facturado', async () => {
      const variantes = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[variantes[0]!, 10], [variantes[1]!, 5]]);
      const [ambar, verde] = orden.lineas;
      const primera = await c.recibir([orden], [[ambar!]]);
      const segunda = await c.recibir([orden], [[verde!, { remito: 5 }]]);

      const ajena = await c
        .registrarFactura(factura(compras.proveedorId, [facturar(verde!, 5)], { recepcionIds: [primera.id] }))
        .expect(409);
      expect(ajena.body.campos).toEqual({ 'lineas.0.varianteId': 'COMPROBANTE_PROVEEDOR_LINEA_REMITO_INVALIDA' });
      const sinLineas = await c
        .registrarFactura(factura(compras.proveedorId, [facturar(ambar!)], { recepcionIds: [primera.id, segunda.id] }))
        .expect(409);
      expect(sinLineas.body.campos).toEqual({ 'recepcionIds.1': 'COMPROBANTE_PROVEEDOR_REMITO_SIN_LINEAS' });
      await c
        .registrarFactura(factura(compras.proveedorId, [facturar(ambar!)], { recepcionIds: [primera.id] }))
        .expect(201);
      const repetida = await c
        .registrarFactura(factura(compras.proveedorId, [facturar(ambar!)], { recepcionIds: [primera.id] }))
        .expect(409);
      expect(repetida.body.campos).toEqual({ 'recepcionIds.0': 'COMPROBANTE_PROVEEDOR_REMITO_NO_DISPONIBLE' });
    });

    it('un remito con mercadería de dos órdenes necesita dos facturas', async () => {
      const [ambar, verde] = await compras.crearProducto('CRI-077');
      const una = await compras.crearOrden([[ambar!, 10]]);
      const otra = await compras.crearOrden([[verde!, 10]]);
      const remito = await c.recibir([una, otra], [[una.lineas[0]!], [otra.lineas[0]!]]);
      const { body } = await c
        .registrarFactura(
          factura(compras.proveedorId, [facturar(una.lineas[0]!), facturar(otra.lineas[0]!)], { recepcionIds: [remito.id] }),
        )
        .expect(409);
      expect(body.campos).toEqual({ 'lineas.1.varianteId': 'COMPROBANTE_PROVEEDOR_VARIAS_ORDENES' });
      for (const orden of [una, otra]) {
        await c
          .registrarFactura(factura(compras.proveedorId, [facturar(orden.lineas[0]!)], { recepcionIds: [remito.id] }))
          .expect(201);
      }
    });

    it('no controla la tolerancia de cantidad, que ya rigió para el remito', async () => {
      const { orden } = await ordenDeBienes();
      const remito = await c.recibir([orden], [[orden.lineas[0]!]]);
      await c
        .registrarFactura(
          factura(compras.proveedorId, [facturar(orden.lineas[0]!, 12)], { recepcionIds: [remito.id] }),
          compras.compras,
        )
        .expect(201);
    });

    it('no se combina una orden con remitos', async () => {
      const { orden } = await ordenDeBienes(20);
      const remito = await c.recibir([orden], [[orden.lineas[0]!]]);
      const { body } = await c.registrarFactura(contra(orden, undefined, { recepcionIds: [remito.id] })).expect(409);
      expect(body.code).toBe('COMPROBANTE_PROVEEDOR_ASOCIACION_MIXTA');
    });
  });

  describe('Servicios', () => {
    it('la factura invoca la orden, que avanza con lo facturado', async () => {
      const [servicio] = await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' });
      const orden = await compras.crearOrden([[servicio!, 10]]);
      const { body: precarga } = await c.consultar('/ordenes-por-facturar', { proveedorId: compras.proveedorId }).expect(200);
      expect(precarga.datos[0]).toMatchObject({ id: orden.id, tipo: 'SERVICIO', lineas: [{ pendiente: 10, maximo: 10 }] });

      const { body } = await c.registrarFactura(contra(orden, [facturar(orden.lineas[0]!, 4)])).expect(201);
      expect(body.datos.lineas[0].imputacion).toEqual({ facturado: 4, remitos: null, diferencia: 0, cobertura: 'CUBIERTA' });
      expect(await compras.obtenerOrden(orden.id)).toMatchObject({
        estado: 'PARCIALMENTE_RECIBIDA',
        lineas: [{ cantidadFacturada: 4, cantidadPendiente: 6 }],
      });
      await c.registrarFactura(contra(orden, [facturar(orden.lineas[0]!, 6)])).expect(201);
      expect((await compras.obtenerOrden(orden.id)).estado).toBe('COMPLETADA');
    });

    it('sin orden exige el permiso y una condición activa, y copia la tasa del proveedor', async () => {
      await compras.cambiarProveedor({ tasaInteresMoraAnual: 36 });
      const [servicio] = await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' });
      const lineas = [{ lineaOrdenId: null, varianteId: servicio!.id, cantidad: 1, precioUnitario: 500 }];
      const cuerpo = factura(compras.proveedorId, lineas, { condicionPagoId: compras.condicionPagoId });
      const sinPermiso = await c.registrarFactura(cuerpo, compras.compras).expect(409);
      expect(sinPermiso.body.campos).toEqual({ ordenId: 'COMPROBANTE_PROVEEDOR_SIN_ORDEN_NO_PERMITIDA' });
      const sinCondicion = await c.registrarFactura({ ...cuerpo, condicionPagoId: null }).expect(409);
      expect(sinCondicion.body.campos).toEqual({ condicionPagoId: 'COMPROBANTE_PROVEEDOR_CONDICION_NO_DISPONIBLE' });
      const { body } = await c.registrarFactura(cuerpo).expect(201);
      expect(body.datos).toMatchObject({ orden: null, condicion: { nombre: 'Contado', tasaInteresMoraAnual: 36 } });
    });

    it('un bien sin orden siempre necesita su remito', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const linea = { lineaOrdenId: null, varianteId: ambar!.id, cantidad: 3, precioUnitario: 100 };
      const cambios = { condicionPagoId: compras.condicionPagoId };
      const { body } = await c.registrarFactura(factura(compras.proveedorId, [linea], cambios)).expect(409);
      expect(body.campos).toEqual({ 'lineas.0.varianteId': 'COMPROBANTE_PROVEEDOR_BIEN_SIN_REMITO' });

      const remito = await c.recibir([], [[{ id: null as never, varianteId: ambar!.id }, { remito: 3 }]]);
      const conRemito = factura(compras.proveedorId, [{ ...linea, precioUnitario: 900 }], {
        ...cambios,
        recepcionIds: [remito.id],
      });
      await c.registrarFactura(conRemito, compras.compras).expect(409);
      // Sin orden no hay precio contra el cual controlar la tolerancia
      const { body: registrada } = await c.registrarFactura(conRemito).expect(201);
      expect(registrada.datos).toMatchObject({ orden: null, aprobador: null });
    });
  });

  describe('Datos fiscales y tolerancias', () => {
    it('controla la suma del total y la de las líneas', async () => {
      const { orden } = await ordenDeBienes();
      const total = await c.registrarFactura(contra(orden, undefined, { importeTotal: 1200 })).expect(409);
      expect(total.body.campos).toEqual({ importeTotal: 'COMPROBANTE_PROVEEDOR_TOTAL_NO_COINCIDE' });
      const lineas = await c
        .registrarFactura(contra(orden, undefined, { importeNeto: 900, importeTotal: 1110 }))
        .expect(409);
      expect(lineas.body.campos).toEqual({ importeNeto: 'COMPROBANTE_PROVEEDOR_LINEAS_NO_COINCIDEN' });
      // El exento también forma parte de las líneas; las percepciones, solo del total
      await c
        .registrarFactura(
          contra(orden, undefined, {
            importeNeto: 600,
            importeExento: 400,
            importeIva: 126,
            importePercepciones: 30.5,
            importeTotal: 1156.5,
          }),
        )
        .expect(201);
    });

    it('es única por proveedor, tipo, letra, punto de venta y número', async () => {
      const { orden } = await ordenDeBienes(30);
      const numeracion = { puntoVenta: 2, numero: 777 };
      await c.registrarFactura(contra(orden, undefined, numeracion)).expect(201);
      const { body } = await c.registrarFactura(contra(orden, undefined, numeracion)).expect(409);
      expect(body.campos).toEqual({ numero: 'COMPROBANTE_PROVEEDOR_REPETIDO' });
      await c.registrarFactura(contra(orden, undefined, { ...numeracion, letra: 'B' })).expect(201);
    });

    it('rechaza una emisión futura, un vencimiento sin CAE y un CAE incompleto', async () => {
      const { orden } = await ordenDeBienes();
      const futura = await c
        .registrarFactura(contra(orden, undefined, { fechaEmision: sumarDias(diaEnArgentina(), 1) }))
        .expect(409);
      expect(futura.body.campos).toEqual({ fechaEmision: 'COMPROBANTE_PROVEEDOR_FECHA_FUTURA' });
      const sinCae = await c.registrarFactura(contra(orden, undefined, { fechaVencimientoCae: '2030-01-01' })).expect(400);
      expect(sinCae.body.campos).toEqual({ cae: 'REQUERIDO' });
      const incompleto = await c.registrarFactura(contra(orden, undefined, { cae: '123' })).expect(400);
      expect(incompleto.body.campos).toEqual({ cae: 'FORMATO_INVALIDO' });
    });

    it('rechaza un proveedor inactivo, una línea repetida y una orden ajena', async () => {
      const { orden } = await ordenDeBienes();
      const repetida = await c
        .registrarFactura(contra(orden, [facturar(orden.lineas[0]!, 5), facturar(orden.lineas[0]!, 5)]))
        .expect(409);
      expect(repetida.body.campos).toEqual({ 'lineas.1.varianteId': 'COMPROBANTE_PROVEEDOR_LINEA_REPETIDA' });
      const ajena = await c
        .registrarFactura(factura(compras.otroProveedorId, [facturar(orden.lineas[0]!)], { ordenId: orden.id }))
        .expect(409);
      expect(ajena.body.campos).toEqual({ ordenId: 'COMPROBANTE_PROVEEDOR_ORDEN_NO_DISPONIBLE' });
      await compras.cambiarProveedor({ activo: false });
      const inactivo = await c.registrarFactura(contra(orden)).expect(409);
      expect(inactivo.body.campos).toEqual({ proveedorId: 'COMPROBANTE_PROVEEDOR_PROVEEDOR_NO_DISPONIBLE' });
    });

    it('la tolerancia de precio rige por línea y la total, sobre el neto, aunque las líneas estén dentro de la suya', async () => {
      await compras.fijarTolerancias({ precio: 10, total: 5 });
      const { orden } = await ordenDeBienes();
      // 8 % por línea: dentro de la de precio y fuera de la total
      const total = await c.registrarFactura(contra(orden, [facturar(orden.lineas[0]!, 10, 108)]), compras.compras).expect(409);
      expect(total.body).toMatchObject({
        code: 'COMPROBANTE_PROVEEDOR_TOLERANCIA_SUPERADA',
        excesos: [{ campo: 'importeNeto', maximo: 1050, exceso: 30 }],
      });
      const ambas = await c.registrarFactura(contra(orden, [facturar(orden.lineas[0]!, 10, 112)]), compras.compras).expect(409);
      expect(ambas.body.excesos).toEqual([
        { campo: 'lineas.0.precioUnitario', maximo: 110, exceso: 2 },
        { campo: 'importeNeto', maximo: 1050, exceso: 70 },
      ]);
      expect(await cantidadDeComprobantes()).toBe(0);
      // Un precio menor no supera nada
      await c.registrarFactura(contra(orden, [facturar(orden.lineas[0]!, 10, 90)]), compras.compras).expect(201);
    });

    it('la tolerancia de precio también rige contra los remitos y se aprueba con un motivo', async () => {
      const { orden } = await ordenDeBienes();
      const remito = await c.recibir([orden], [[orden.lineas[0]!]]);
      const cuerpo = factura(compras.proveedorId, [facturar(orden.lineas[0]!, 10, 101)], { recepcionIds: [remito.id] });
      await c.registrarFactura({ ...cuerpo, motivoAprobacion: 'Aumento' }, compras.compras).expect(409);
      const { body } = await c.registrarFactura({ ...cuerpo, motivoAprobacion: ' Aumento informado. ' }).expect(201);
      expect(body.datos).toMatchObject({
        aprobador: 'gerente',
        fechaAprobacion: expect.any(String),
        motivoAprobacion: 'Aumento informado.',
        lineas: [{ desvioPrecio: 1 }],
      });
    });

    it('propone la letra según la condición tributaria del proveedor y la del negocio', async () => {
      const em = contexto.orm.em.fork();
      const fiscales = em.create(DatosFiscales, {
        cuit: null,
        razonSocial: null,
        condicionIva: CondicionIva.RESPONSABLE_INSCRIPTO,
        puntoVenta: 1,
        alicuotaIvaGeneral: 21,
        preciosIncluyenIva: true,
        montoMaximoTicket: null,
        montoIdentificacionConsumidorFinal: 1_000_000,
      });
      await em.flush();
      const letra = async () =>
        (await c.consultar('/propuesta', { proveedorId: compras.proveedorId }).expect(200)).body.datos.letra;
      expect(await letra()).toBe('A');
      fiscales.condicionIva = CondicionIva.MONOTRIBUTISTA;
      await em.flush();
      expect(await letra()).toBe('B');
      await compras.cambiarProveedor({ condicionTributaria: CondicionTributaria.MONOTRIBUTO });
      expect(await letra()).toBe('C');
    });
  });

  describe('Recepción contra facturas', () => {
    const recibirContra = (facturaIds: number[], lineas: object[], cambios: object = {}) =>
      request(contexto.app)
        .post('/api/recepciones')
        .set('Cookie', gerente)
        .send({
          proveedorId: compras.proveedorId,
          numeroRemito: 'R-F1',
          fechaRecepcion: diaEnArgentina(),
          observaciones: null,
          ordenIds: [],
          facturaIds,
          lineas,
          motivoAprobacion: null,
          ...cambios,
        });
    const linea = (orden: OrdenDePrueba, indice = 0, cambios: object = {}) => ({
      lineaOrdenId: orden.lineas[indice]!.id,
      varianteId: orden.lineas[indice]!.varianteId,
      cantidadRemito: 10,
      cantidadRecibida: 10,
      estadoProducto: 'CONFORME',
      observacion: null,
      ...cambios,
    });

    it('no se combinan órdenes con facturas ni se agregan variantes que las facturas no incluyen', async () => {
      const variantes = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[variantes[0]!, 10], [variantes[1]!, 10]]);
      const { body } = await c.registrarFactura(contra(orden)).expect(201);
      const mixta = await recibirContra([body.datos.id], [linea(orden)], { ordenIds: [orden.id] }).expect(409);
      expect(mixta.body.code).toBe('RECEPCION_ASOCIACION_MIXTA');
      const ajena = await recibirContra([body.datos.id], [linea(orden), linea(orden, 1)]).expect(409);
      expect(ajena.body.campos).toEqual({ 'lineas.1.varianteId': 'RECEPCION_LINEA_FACTURA_INVALIDA' });
    });

    it('cada factura tiene una línea y una ya cubierta no se invoca', async () => {
      const variantes = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[variantes[0]!, 10], [variantes[1]!, 10]]);
      const una = (await c.registrarFactura(contra(orden)).expect(201)).body.datos;
      const otra = (await c.registrarFactura(contra(orden, [facturar(orden.lineas[1]!)])).expect(201)).body.datos;
      const sinLineas = await recibirContra([una.id, otra.id], [linea(orden)]).expect(409);
      expect(sinLineas.body.campos).toEqual({ 'facturaIds.1': 'RECEPCION_FACTURA_SIN_LINEAS' });
      await recibirContra([una.id, otra.id], [linea(orden), linea(orden, 1)]).expect(201);
      const cubierta = await recibirContra([una.id], [linea(orden)], { numeroRemito: 'R-F2' }).expect(409);
      expect(cubierta.body.campos).toEqual({ 'facturaIds.0': 'RECEPCION_FACTURA_NO_DISPONIBLE' });
    });

    it('un sobrante cabe en lo que falta cubrir más lo que le queda por consumir a la orden', async () => {
      const { orden } = await ordenDeBienes(12);
      const { body } = await c.registrarFactura(contra(orden)).expect(201);
      const excedido = await recibirContra([body.datos.id], [linea(orden, 0, { cantidadRecibida: 13 })]).expect(409);
      expect(excedido.body.campos).toEqual({ 'lineas.0.cantidadRecibida': 'RECEPCION_SOBRANTE_NO_ADMITIDO' });
      await recibirContra([body.datos.id], [linea(orden, 0, { cantidadRecibida: 12 })]).expect(201);
      expect(await compras.obtenerOrden(orden.id)).toMatchObject({
        estado: 'COMPLETADA',
        lineas: [{ cantidadConsumida: 12, cantidadRecibida: 12, cantidadFacturada: 10 }],
      });
    });
  });

  describe('Nota de crédito', () => {
    const conFactura = async () => {
      const { orden } = await ordenDeBienes();
      const { body } = await c.registrarFactura(contra(orden)).expect(201);
      return { orden, original: body.datos };
    };

    it('lleva la letra de su factura, queda imputada y descuenta lo facturado', async () => {
      const { orden, original } = await conFactura();
      const { body } = await c.registrarNota(nota(original.id, [{ lineaFacturaId: original.lineas[0].id, cantidad: 3 }])).expect(201);
      expect(body.datos).toMatchObject({
        tipo: 'NOTA_CREDITO',
        letra: 'A',
        estado: 'IMPUTADO',
        facturaOriginal: { id: original.id },
        condicion: null,
        importeTotal: 363,
        lineas: [{ cantidad: 3, imputacion: null }],
      });
      const actual = await c.obtener(original.id);
      expect(actual).toMatchObject({ importeAcreditable: 847, notasCredito: [{ id: body.datos.id }] });
      expect(actual.lineas[0]).toMatchObject({ cantidadAcreditada: 3, imputacion: { facturado: 7 } });
      // No libera lo consumido
      expect((await compras.obtenerOrden(orden.id)).lineas[0]).toMatchObject({ cantidadConsumida: 10, cantidadFacturada: 7 });
    });

    it('con cantidad 0 ajusta solo el importe', async () => {
      const { original } = await conFactura();
      const lineaFacturaId = original.lineas[0].id;
      const sinImporte = await c.registrarNota(nota(original.id, [{ lineaFacturaId, cantidad: 0 }], importesDe(50))).expect(400);
      expect(sinImporte.body.campos).toEqual({ 'lineas.0.importe': 'REQUERIDO' });
      const { body } = await c.registrarNota(nota(original.id, [{ lineaFacturaId, cantidad: 0, importe: 50 }])).expect(201);
      expect(body.datos.lineas[0]).toMatchObject({ cantidad: 0, precioUnitario: 0, subtotal: 50 });
      expect((await c.obtener(original.id)).lineas[0].imputacion.facturado).toBe(10);
    });

    it('no supera las unidades ni el importe de la factura', async () => {
      const { original } = await conFactura();
      const lineaFacturaId = original.lineas[0].id;
      const unidades = await c
        .registrarNota(nota(original.id, [{ lineaFacturaId, cantidad: 11, precioUnitario: 10 }]))
        .expect(409);
      expect(unidades.body.campos).toEqual({ 'lineas.0.cantidad': 'COMPROBANTE_PROVEEDOR_CANTIDAD_ACREDITABLE_SUPERADA' });
      await c.registrarNota(nota(original.id, [{ lineaFacturaId, cantidad: 6 }])).expect(201);
      const importe = await c.registrarNota(nota(original.id, [{ lineaFacturaId, cantidad: 4, precioUnitario: 101 }])).expect(409);
      expect(importe.body.campos).toEqual({ importeTotal: 'COMPROBANTE_PROVEEDOR_IMPORTE_ACREDITABLE_SUPERADO' });
    });

    it('cubre una incidencia resuelta con nota de crédito una sola vez y no cuenta para la imputación', async () => {
      const { orden } = await ordenDeBienes();
      const remito = await c.recibir([orden], [[orden.lineas[0]!, { remito: 10, recibida: 8 }]]);
      const lineaRecepcionId = remito.lineas[0].id as number;
      await c.resolver(lineaRecepcionId, { resolucion: 'NOTA_CREDITO_PROVEEDOR' }).expect(200);
      const original = (
        await c
          .registrarFactura(factura(compras.proveedorId, [facturar(orden.lineas[0]!)], { recepcionIds: [remito.id] }))
          .expect(201)
      ).body.datos;
      const lineaFacturaId = original.lineas[0].id;
      expect(original.incidenciasPorAcreditar).toEqual([
        expect.objectContaining({ lineaRecepcionId, recepcionId: remito.id, lineaFacturaId, unidades: 2 }),
      ]);

      const linea = { lineaFacturaId, lineaRecepcionId, cantidad: 3 };
      const excedida = await c.registrarNota(nota(original.id, [linea])).expect(409);
      expect(excedida.body.campos).toEqual({ 'lineas.0.cantidad': 'COMPROBANTE_PROVEEDOR_CANTIDAD_INCIDENCIA_SUPERADA' });
      const { body } = await c.registrarNota(nota(original.id, [{ ...linea, cantidad: 2 }])).expect(201);
      expect(body.datos.lineas[0].incidencia).toEqual({
        lineaRecepcionId,
        recepcionId: remito.id,
        numeroRemito: remito.numeroRemito,
      });
      const actual = await c.obtener(original.id);
      expect(actual.incidenciasPorAcreditar).toEqual([]);
      expect(actual.lineas[0]).toMatchObject({
        cantidadAcreditada: 2,
        imputacion: { facturado: 10, remitos: 10, diferencia: 0, cobertura: 'CUBIERTA' },
      });
      const repetida = await c.registrarNota(nota(original.id, [{ ...linea, cantidad: 1 }])).expect(409);
      expect(repetida.body.campos).toEqual({ 'lineas.0.lineaRecepcionId': 'COMPROBANTE_PROVEEDOR_INCIDENCIA_NO_DISPONIBLE' });
    });

    it('se registra con el proveedor inactivo y no referencia otra nota', async () => {
      const { original } = await conFactura();
      await compras.cambiarProveedor({ activo: false });
      const { body } = await c.registrarNota(nota(original.id, [{ lineaFacturaId: original.lineas[0].id, cantidad: 1 }])).expect(201);
      const ajena = await c.registrarNota(nota(body.datos.id, [{ lineaFacturaId: body.datos.lineas[0].id, cantidad: 1 }])).expect(409);
      expect(ajena.body.campos).toEqual({ facturaId: 'COMPROBANTE_PROVEEDOR_FACTURA_NO_ACREDITABLE' });
    });
  });

  describe('Consulta y archivo', () => {
    it('lista con búsqueda por proveedor o número y filtros por tipo, estado y fechas', async () => {
      const { orden } = await ordenDeBienes(30);
      const una = (await c.registrarFactura(contra(orden, undefined, { puntoVenta: 4, numero: 5001 })).expect(201)).body.datos;
      const otra = (
        await c
          .registrarFactura(contra(orden, undefined, { puntoVenta: 5, numero: 5001, fechaEmision: sumarDias(diaEnArgentina(), -40) }))
          .expect(201)
      ).body.datos;
      const credito = (
        await c.registrarNota(nota(una.id, [{ lineaFacturaId: una.lineas[0].id, cantidad: 1 }], { puntoVenta: 9, numero: 88 })).expect(201)
      ).body.datos;
      const ids = async (query: object) =>
        (await c.consultar('', query).expect(200)).body.datos.map((fila: { id: number }) => fila.id);

      expect(await ids({ q: 'rigolleau' })).toHaveLength(3);
      expect((await ids({ q: '5001' })).sort()).toEqual([una.id, otra.id].sort());
      expect(await ids({ q: '4-5001' })).toEqual([una.id]);
      expect(await ids({ q: 'FA-A 0005-00005001' })).toEqual([otra.id]);
      expect(await ids({ tipo: 'NOTA_CREDITO' })).toEqual([credito.id]);
      expect(await ids({ estado: 'PENDIENTE', desde: diaEnArgentina() })).toEqual([una.id]);
      expect(await ids({ proveedorId: compras.otroProveedorId })).toEqual([]);
    });

    it('exige compras:gestionar', async () => {
      const deposito = await compras.sesion('deposito', ['recepciones:registrar']);
      await c.consultar('', {}, deposito).expect(403);
      await c.consultar('/propuesta', { proveedorId: compras.proveedorId }, deposito).expect(403);
      await c.registrarFactura({}, deposito).expect(403);
      await c.registrarNota({}, deposito).expect(403);
    });

    it('el archivo se adjunta una sola vez y se descarga con la denominación', async () => {
      const { orden } = await ordenDeBienes();
      const { body } = await c.registrarFactura(contra(orden, undefined, { puntoVenta: 1, numero: 4321 })).expect(201);
      const ruta = `${RUTA_COMPROBANTES}/${body.datos.id}/archivo`;
      const adjuntar = (tipo: string, contenido: Buffer) =>
        request(contexto.app).post(ruta).set('Cookie', gerente).set('Content-Type', tipo).send(contenido);
      await c.consultar(`/${body.datos.id}/archivo`).expect(404);
      const invalido = await adjuntar('application/pdf', Buffer.from('texto')).expect(409);
      expect(invalido.body.code).toBe('COMPROBANTE_PROVEEDOR_ARCHIVO_FORMATO');
      const adjunto = await adjuntar('application/pdf', PDF).expect(201);
      expect(adjunto.body.datos.tieneArchivo).toBe(true);
      const repetido = await adjuntar('application/pdf', PDF).expect(409);
      expect(repetido.body.code).toBe('COMPROBANTE_PROVEEDOR_ARCHIVO_YA_ADJUNTO');
      const descarga = await c.consultar(`/${body.datos.id}/archivo`).expect(200);
      expect(descarga.headers['content-disposition']).toBe('attachment; filename="fa-a-0001-00004321.pdf"');
    });

    it('el proveedor, la variante y el producto facturados quedan en uso, y la orden facturada no se cancela', async () => {
      const { orden, variantes } = await ordenDeBienes();
      await c.registrarFactura(contra(orden)).expect(201);
      await contexto.enContexto(async () => {
        expect(await estaEnUso('proveedor', compras.proveedorId)).toBe(true);
        expect(await estaEnUso('variante', variantes[0]!.id)).toBe(true);
      });
      const { body } = await request(contexto.app)
        .post(`/api/ordenes-compra/${orden.id}/cancelar`)
        .set('Cookie', gerente)
        .expect(409);
      expect(body.code).toBe('ORDEN_COMPRA_CON_DOCUMENTOS');
    });
  });
});
