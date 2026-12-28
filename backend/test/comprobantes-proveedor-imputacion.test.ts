import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { CompromisoPago } from '../src/modules/compromisos-pago/compromiso-pago.entity';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { circuito, factura, facturar, nota, type Circuito } from './apoyo/comprobantes-proveedor';
import { prepararCompras, type Compras, type OrdenDePrueba } from './apoyo/compras';
import { usarContextoDePrueba } from './apoyo/contexto';

describe('Imputación y anulación de comprobantes de proveedor', () => {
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

  const ordenDeBienes = async (cantidad = 10): Promise<OrdenDePrueba> => {
    const [variante] = await compras.crearProducto('CRI-077');
    return compras.crearOrden([[variante!, cantidad]]);
  };
  const estadoDe = async (id: number): Promise<string> => (await c.obtener(id)).estado;
  const cerrar = (orden: OrdenDePrueba) =>
    request(contexto.app)
      .post(`/api/ordenes-compra/${orden.id}/cerrar-con-faltante`)
      .set('Cookie', gerente)
      .send({ motivo: 'El proveedor discontinuó el producto.' })
      .expect(200);

  describe('Factura que llega antes que el remito', () => {
    it('espera en PENDIENTE y se imputa cuando los remitos completan lo facturado', async () => {
      const orden = await ordenDeBienes();
      const original = await c.facturarLinea(orden, 10);
      expect(original.estado).toBe('PENDIENTE');
      await c.recibir([], [[orden.lineas[0]!, { remito: 6 }]], { facturaIds: [original.id] });
      expect(await estadoDe(original.id)).toBe('PENDIENTE');
      await c.recibir([], [[orden.lineas[0]!, { remito: 4 }]], { facturaIds: [original.id] });
      expect(await estadoDe(original.id)).toBe('IMPUTADO');
    });

    it('compara con la cantidad del remito y no con la recibida', async () => {
      const orden = await ordenDeBienes();
      const original = await c.facturarLinea(orden, 10);
      await c.recibir([], [[orden.lineas[0]!, { remito: 10, recibida: 7 }]], { facturaIds: [original.id] });
      expect(await estadoDe(original.id)).toBe('IMPUTADO');
    });

    it('si el remito trae más, espera la factura de la diferencia y se imputan juntas', async () => {
      const orden = await ordenDeBienes(20);
      const original = await c.facturarLinea(orden, 10);
      const remito = await c.recibir([], [[orden.lineas[0]!, { remito: 12 }]], { facturaIds: [original.id] });
      expect(await estadoDe(original.id)).toBe('PENDIENTE');
      const diferencia = await c.facturarLinea(orden, 2, { recepcionIds: [remito.id] });
      expect(diferencia.estado).toBe('IMPUTADO');
      expect(await estadoDe(original.id)).toBe('IMPUTADO');
    });

    it('RNS-OC-07: el cierre con faltante observa lo facturado de más y una nota de crédito lo resuelve', async () => {
      const orden = await ordenDeBienes();
      const original = await c.facturarLinea(orden, 10);
      await c.recibir([], [[orden.lineas[0]!, { remito: 6 }]], { facturaIds: [original.id] });
      await cerrar(orden);
      const observada = await c.obtener(original.id);
      expect(observada.estado).toBe('OBSERVADO');
      expect(observada.lineas[0].imputacion).toMatchObject({ facturado: 10, remitos: 6, cobertura: 'EXCEDE' });
      await c.acreditar(original, 4);
      expect(await estadoDe(original.id)).toBe('IMPUTADO');
    });

    it('una nota de crédito por las unidades que no van a llegar la imputa sin cerrar la orden', async () => {
      const orden = await ordenDeBienes();
      const original = await c.facturarLinea(orden, 10);
      await c.recibir([], [[orden.lineas[0]!, { remito: 6 }]], { facturaIds: [original.id] });
      await c.acreditar(original, 4);
      expect(await estadoDe(original.id)).toBe('IMPUTADO');
    });
  });

  describe('Factura que llega después que los remitos', () => {
    it('igual a sus remitos, se imputa al registrarse', async () => {
      const orden = await ordenDeBienes();
      const primera = await c.recibir([orden], [[orden.lineas[0]!, { remito: 6 }]]);
      const segunda = await c.recibir([orden], [[orden.lineas[0]!, { remito: 4 }]]);
      expect((await c.facturarLinea(orden, 10, { recepcionIds: [primera.id, segunda.id] })).estado).toBe('IMPUTADO');
    });

    it('con más unidades que los remitos queda OBSERVADA, también con permiso de aprobación', async () => {
      const orden = await ordenDeBienes(20);
      const remito = await c.recibir([orden], [[orden.lineas[0]!]]);
      const original = await c.facturarLinea(orden, 12, {
        recepcionIds: [remito.id],
        motivoAprobacion: 'Se acepta la diferencia.',
      });
      expect(original).toMatchObject({ estado: 'OBSERVADO', anulable: true, impedimentoAnulacion: null });
    });

    it('un importe acreditado no la resuelve, porque la imputación compara unidades', async () => {
      const orden = await ordenDeBienes(20);
      const remito = await c.recibir([orden], [[orden.lineas[0]!]]);
      const original = await c.facturarLinea(orden, 12, { recepcionIds: [remito.id] });
      await c
        .registrarNota(nota(original.id, [{ lineaFacturaId: original.lineas[0].id, cantidad: 0, importe: 200 }]))
        .expect(201);
      expect(await estadoDe(original.id)).toBe('OBSERVADO');
      await c.acreditar(original, 2);
      expect(await estadoDe(original.id)).toBe('IMPUTADO');
    });

    it('una variante sin orden se compara con los remitos sin orden', async () => {
      const [variante] = await compras.crearProducto('CRI-077');
      const remito = await c.recibir([], [[{ id: null as never, varianteId: variante!.id }, { remito: 3 }]]);
      const cuerpo = (cantidad: number) =>
        factura(compras.proveedorId, [{ lineaOrdenId: null, varianteId: variante!.id, cantidad, precioUnitario: 100 }], {
          recepcionIds: [remito.id],
          condicionPagoId: compras.condicionPagoId,
        });
      const una = await c.registrarFactura(cuerpo(1)).expect(201);
      expect(una.body.datos.estado).toBe('PENDIENTE');
      const otra = await c.registrarFactura(cuerpo(2)).expect(201);
      expect(otra.body.datos.estado).toBe('IMPUTADO');
      expect(await estadoDe(una.body.datos.id)).toBe('IMPUTADO');
    });
  });

  describe('Grupo con varias facturas y remitos', () => {
    it('mientras una factura esté OBSERVADA, las demás esperan; al resolverse, se imputan juntas', async () => {
      const variantes = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[variantes[0]!, 20], [variantes[1]!, 20]]);
      const [ambar, verde] = orden.lineas;
      const remito = await c.recibir([orden], [[ambar!], [verde!]]);
      const contraRemito = (lineas: Parameters<typeof factura>[1]) =>
        c.registrarFactura(factura(compras.proveedorId, lineas, { recepcionIds: [remito.id] })).expect(201);

      const observada = (await contraRemito([facturar(ambar!, 12)])).body.datos;
      const enEspera = (await contraRemito([facturar(verde!, 10)])).body.datos;
      expect(observada.estado).toBe('OBSERVADO');
      // Sus líneas están cubiertas, pero espera a la observada
      expect(enEspera).toMatchObject({ estado: 'PENDIENTE', lineas: [{ imputacion: { cobertura: 'CUBIERTA' } }] });

      await c.acreditar(observada, 2);
      expect(await estadoDe(observada.id)).toBe('IMPUTADO');
      expect(await estadoDe(enEspera.id)).toBe('IMPUTADO');
    });

    it('queda OBSERVADA la que excede y una IMPUTADA conserva su estado', async () => {
      const orden = await ordenDeBienes(20);
      const una = await c.recibir([orden], [[orden.lineas[0]!, { remito: 6 }]]);
      const otra = await c.recibir([orden], [[orden.lineas[0]!, { remito: 4 }]]);
      const imputada = await c.facturarLinea(orden, 6, { recepcionIds: [una.id] });
      expect(imputada.estado).toBe('IMPUTADO');
      const excedida = await c.facturarLinea(orden, 5, { recepcionIds: [otra.id] });
      expect(excedida.estado).toBe('OBSERVADO');
      expect(await estadoDe(imputada.id)).toBe('IMPUTADO');
    });

    it('dos facturas anticipadas comparten un remito y se imputan a la vez', async () => {
      const orden = await ordenDeBienes();
      const una = await c.facturarLinea(orden, 6);
      const otra = await c.facturarLinea(orden, 4);
      const ids = { facturaIds: [una.id, otra.id] };
      await c.recibir([], [[orden.lineas[0]!, { remito: 8 }]], ids);
      expect([await estadoDe(una.id), await estadoDe(otra.id)]).toEqual(['IMPUTADO', 'PENDIENTE']);
      await c.recibir([], [[orden.lineas[0]!, { remito: 2 }]], { facturaIds: [otra.id] });
      expect(await estadoDe(otra.id)).toBe('IMPUTADO');
    });
  });

  describe('Servicios y reposiciones', () => {
    it('la factura de servicios se imputa al registrarse, con orden o sin ella', async () => {
      const [servicio] = await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' });
      const orden = await compras.crearOrden([[servicio!, 10]]);
      expect((await c.facturarLinea(orden, 4)).estado).toBe('IMPUTADO');
      const sinOrden = await c
        .registrarFactura(
          factura(compras.proveedorId, [{ lineaOrdenId: null, varianteId: servicio!.id, cantidad: 1, precioUnitario: 500 }], {
            condicionPagoId: compras.condicionPagoId,
          }),
        )
        .expect(201);
      expect(sinOrden.body.datos.estado).toBe('IMPUTADO');
    });

    it('el remito de reposición no se factura de nuevo', async () => {
      const orden = await ordenDeBienes();
      const original = await c.facturarLinea(orden, 10);
      const remito = await c.recibir([], [[orden.lineas[0]!, { remito: 10, recibida: 8 }]], { facturaIds: [original.id] });
      expect(await estadoDe(original.id)).toBe('IMPUTADO');
      await c
        .resolver(remito.lineas[0].id, {
          resolucion: 'ESPERAR_REPOSICION',
          fechaEntregaComprometida: sumarDias(diaEnArgentina(), 5),
        })
        .expect(200);
      await c.recibir([orden], [[orden.lineas[0]!, { remito: 2 }]]);
      expect(await estadoDe(original.id)).toBe('IMPUTADO');
      const precarga = await c.consultar('/remitos-por-facturar', { proveedorId: compras.proveedorId }).expect(200);
      expect(precarga.body.total).toBe(0);
    });
  });

  describe('POST /api/comprobantes-proveedor/:id/anular', () => {
    it('una factura libera lo que consumió de su orden y no se anula dos veces', async () => {
      const orden = await ordenDeBienes();
      const original = await c.facturarLinea(orden, 10);
      const { body } = await c.anular(original.id).expect(200);
      expect(body.datos).toMatchObject({ estado: 'ANULADO', anulable: false, impedimentoAnulacion: null });
      expect((await compras.obtenerOrden(orden.id)).lineas[0]).toMatchObject({ cantidadConsumida: 0, cantidadFacturada: 0 });
      expect((await c.anular(original.id).expect(409)).body.code).toBe('COMPROBANTE_PROVEEDOR_YA_ANULADO');
      await c.facturarLinea(orden, 10);
    });

    it('su número no vuelve a registrarse', async () => {
      const orden = await ordenDeBienes();
      const numeracion = { puntoVenta: 2, numero: 901 };
      const original = await c.facturarLinea(orden, 10, numeracion);
      await c.anular(original.id).expect(200);
      const { body } = await c
        .registrarFactura(
          factura(compras.proveedorId, [facturar(orden.lineas[0]!)], { ordenId: orden.id, ...numeracion }),
        )
        .expect(409);
      expect(body.campos).toEqual({ numero: 'COMPROBANTE_PROVEEDOR_REPETIDO' });
    });

    it('una observada anulada deja sus remitos por facturar e imputa a las que esperaban', async () => {
      const variantes = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[variantes[0]!, 20], [variantes[1]!, 20]]);
      const [ambar, verde] = orden.lineas;
      const remito = await c.recibir([orden], [[ambar!], [verde!]]);
      const registrar = async (linea: typeof ambar, cantidad: number) =>
        (
          await c
            .registrarFactura(factura(compras.proveedorId, [facturar(linea!, cantidad)], { recepcionIds: [remito.id] }))
            .expect(201)
        ).body.datos;
      const observada = await registrar(ambar, 12);
      const enEspera = await registrar(verde, 10);
      await c.anular(observada.id).expect(200);
      expect(await estadoDe(enEspera.id)).toBe('IMPUTADO');
      const precarga = await c.consultar('/remitos-por-facturar', { proveedorId: compras.proveedorId }).expect(200);
      expect(precarga.body.datos).toEqual([
        expect.objectContaining({
          id: remito.id,
          lineas: [expect.objectContaining({ lineaOrdenId: ambar!.id, pendiente: 10 })],
        }),
      ]);
    });

    it('una de servicios devuelve su orden al estado anterior', async () => {
      const [servicio] = await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' });
      const orden = await compras.crearOrden([[servicio!, 10]]);
      const original = await c.facturarLinea(orden, 10);
      expect((await compras.obtenerOrden(orden.id)).estado).toBe('COMPLETADA');
      await c.anular(original.id).expect(200);
      expect((await compras.obtenerOrden(orden.id)).estado).toBe('ENVIADA');
    });

    it('la impiden sus notas de crédito vigentes y los remitos registrados contra ella', async () => {
      const orden = await ordenDeBienes(20);
      const conNota = await c.facturarLinea(orden, 10);
      const credito = await c.acreditar(conNota, 1);
      expect(await c.obtener(conNota.id)).toMatchObject({ anulable: false, impedimentoAnulacion: 'CON_NOTAS' });
      expect((await c.anular(conNota.id).expect(409)).body.code).toBe('COMPROBANTE_PROVEEDOR_CON_NOTAS');
      await c.anular(credito.id).expect(200);
      await c.anular(conNota.id).expect(200);

      const conRemito = await c.facturarLinea(orden, 10);
      await c.recibir([], [[orden.lineas[0]!, { remito: 4 }]], { facturaIds: [conRemito.id] });
      expect(await c.obtener(conRemito.id)).toMatchObject({ anulable: false, impedimentoAnulacion: 'CON_REMITOS' });
      expect((await c.anular(conRemito.id).expect(409)).body.code).toBe('COMPROBANTE_PROVEEDOR_CON_REMITOS');
    });

    it('una nota de crédito anulada devuelve sus unidades a la factura, salvo que esté IMPUTADA', async () => {
      const orden = await ordenDeBienes(40);
      const observar = async () => {
        const remito = await c.recibir([orden], [[orden.lineas[0]!]]);
        return c.facturarLinea(orden, 12, { recepcionIds: [remito.id] });
      };
      const parcial = await observar();
      const insuficiente = await c.acreditar(parcial, 1);
      expect(await estadoDe(parcial.id)).toBe('OBSERVADO');
      await c.anular(insuficiente.id).expect(200);
      expect((await c.obtener(parcial.id)).lineas[0]).toMatchObject({
        cantidadAcreditada: 0,
        imputacion: { facturado: 12 },
      });

      const resuelta = await observar();
      const credito = await c.acreditar(resuelta, 2);
      expect(await estadoDe(resuelta.id)).toBe('IMPUTADO');
      await c.anular(credito.id).expect(200);
      expect(await estadoDe(resuelta.id)).toBe('IMPUTADO');
    });

    it('elimina sus compromisos de pago', async () => {
      const orden = await ordenDeBienes();
      const remito = await c.recibir([orden], [[orden.lineas[0]!]]);
      const original = await c.facturarLinea(orden, 10, { recepcionIds: [remito.id] });
      expect(original.compromisos).toHaveLength(1);
      const { body } = await c.anular(original.id).expect(200);
      expect(body.datos.compromisos).toEqual([]);
      expect(await contexto.orm.em.fork().count(CompromisoPago, {})).toBe(0);
    });

    it('se anula con el proveedor inactivo y exige compras:gestionar', async () => {
      const orden = await ordenDeBienes();
      const original = await c.facturarLinea(orden, 10);
      const deposito = await compras.sesion('deposito', ['recepciones:registrar']);
      await c.anular(original.id, deposito).expect(403);
      await compras.cambiarProveedor({ activo: false });
      await c.anular(original.id).expect(200);
      await c.anular(999_999).expect(404);
    });
  });
});
