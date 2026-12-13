import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { MovimientoStock } from '../src/modules/stock/movimiento-stock.entity';
import { RecepcionMercaderia } from '../src/modules/recepciones/recepcion-mercaderia.entity';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { estaEnUso } from '../src/shared/db/uso';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { lineaDeOrden, lineaDeVariante, prepararCompras, recepcion, type Compras } from './apoyo/compras';
import { usarContextoDePrueba } from './apoyo/contexto';

const RUTA = '/api/recepciones';
const PDF = Buffer.from('%PDF-1.7 remito de prueba');

describe('Recepciones de mercadería', () => {
  const contexto = usarContextoDePrueba();
  let compras: Compras;
  /** Operario de depósito: solo registra recepciones. */
  let deposito: string[];
  /** Además registra sin orden y aprueba tolerancias. */
  let gerente: string[];

  beforeEach(async () => {
    compras = await prepararCompras(contexto);
    deposito = await compras.sesion('deposito', ['recepciones:registrar']);
    gerente = await compras.sesion('gerente', [
      'recepciones:registrar',
      'compras:registrar-sin-orden',
      'compras:aprobar-tolerancia',
    ]);
  });

  const registrar = (body: object, cookie = deposito) =>
    request(contexto.app).post(RUTA).set('Cookie', cookie).send(body);
  const consultar = (ruta: string, query: object = {}, cookie = deposito) =>
    request(contexto.app).get(`${RUTA}${ruta}`).set('Cookie', cookie).query(query);

  describe('Órdenes por recibir', () => {
    it('informa lo que queda por consumir y el máximo por tolerancia, redondeado hacia abajo', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 48]]);
      await compras.fijarTolerancia(5);
      const { body } = await consultar('/ordenes-por-recibir', { proveedorId: compras.proveedorId }).expect(200);
      expect(body.total).toBe(1);
      expect(body.datos[0]).toMatchObject({ id: orden.id, numeroOrden: orden.numeroOrden, estado: 'ENVIADA' });
      // 48 × 1,05 = 50,4
      expect(body.datos[0].lineas).toEqual([
        expect.objectContaining({
          lineaOrdenId: orden.lineas[0]!.id,
          varianteId: ambar!.id,
          cantidadSolicitada: 48,
          cantidadConsumida: 0,
          pendiente: 48,
          maximo: 50,
          toleranciaPorcentaje: 5,
        }),
      ]);
    });

    it('la precarga de una orden recibida en parte es coherente con lo que queda por consumir', async () => {
      const [ambar, verde] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10], [verde!, 5]]);
      await registrar(
        recepcion(compras.proveedorId, [orden], [
          lineaDeOrden(orden.lineas[0]!, { remito: 4 }),
          lineaDeOrden(orden.lineas[1]!, { remito: 5 }),
        ]),
      ).expect(201);
      const { body } = await consultar('/ordenes-por-recibir', { proveedorId: compras.proveedorId }).expect(200);
      // La línea ya consumida se informa sin pendiente: no se precarga, pero su variante conserva su línea de orden
      expect(body.datos[0].lineas).toEqual([
        expect.objectContaining({ varianteId: ambar!.id, cantidadConsumida: 4, pendiente: 6, maximo: 6 }),
        expect.objectContaining({ varianteId: verde!.id, cantidadConsumida: 5, pendiente: 0, maximo: 0 }),
      ]);
    });

    it('omite las órdenes de servicios, de otro proveedor, canceladas y completas', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const [servicio] = await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' });
      const [ajena] = await compras.crearProducto('BAZ-001', { proveedorId: compras.otroProveedorId });
      await compras.crearOrden([[servicio!, 1]]);
      await compras.crearOrden([[ajena!, 1]], compras.otroProveedorId);
      const cancelada = await compras.crearOrden([[ambar!, 1]]);
      await request(contexto.app)
        .post(`/api/ordenes-compra/${cancelada.id}/cancelar`)
        .set('Cookie', compras.compras)
        .expect(200);
      const completa = await compras.crearOrden([[ambar!, 10]]);
      await registrar(recepcion(compras.proveedorId, [completa], [lineaDeOrden(completa.lineas[0]!)])).expect(201);
      const { body } = await consultar('/ordenes-por-recibir', { proveedorId: compras.proveedorId }).expect(200);
      expect(body).toMatchObject({ datos: [], total: 0 });
    });

    it('busca por número y pagina', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const primera = await compras.crearOrden([[ambar!, 1]]);
      const segunda = await compras.crearOrden([[ambar!, 1]]);
      const query = { proveedorId: compras.proveedorId };
      const porNumero = await consultar('/ordenes-por-recibir', { ...query, q: segunda.numeroOrden }).expect(200);
      expect(porNumero.body.datos.map((o: { id: number }) => o.id)).toEqual([segunda.id]);
      const pagina = await consultar('/ordenes-por-recibir', { ...query, tamanio: 1, pagina: 1 }).expect(200);
      expect(pagina.body).toMatchObject({ total: 2, datos: [{ id: primera.id }] });
    });

    it('con recepciones:registrar alcanza para buscar proveedores activos y variantes de bienes del proveedor', async () => {
      const variantes = await compras.crearProducto('CRI-077');
      await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' });
      await compras.crearProducto('BAZ-001', { proveedorId: compras.otroProveedorId });
      const em = contexto.orm.em.fork();
      (await em.findOneOrFail(Proveedor, compras.otroProveedorId)).activo = false;
      await em.flush();

      const proveedores = await request(contexto.app).get('/api/proveedores').set('Cookie', deposito).expect(200);
      expect(proveedores.body.datos.map((p: { id: number }) => p.id)).toEqual([compras.proveedorId]);
      const { body } = await consultar('/variantes', { proveedorId: compras.proveedorId }).expect(200);
      expect(body.datos.map((v: { varianteId: number }) => v.varianteId).sort()).toEqual(
        variantes.map((v) => v.id).sort(),
      );
      // Las consultas de compras siguen exigiendo su permiso
      await request(contexto.app).get('/api/ordenes-compra').set('Cookie', deposito).expect(403);
    });
  });

  describe('Registro', () => {
    it('registra el remito contra una orden, ingresa el stock y completa la orden', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      expect(await compras.stockDe(ambar!.id)).toEqual({ disponible: 0, pendiente: 10 });
      const { body } = await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!)], { observaciones: ' Sin novedad. ' }),
      ).expect(201);

      expect(body.datos).toMatchObject({
        numeroRemito: '0001-00004521',
        fechaRecepcion: diaEnArgentina(),
        proveedor: 'Cristalería Rigolleau S.A.',
        observaciones: 'Sin novedad.',
        receptor: 'deposito',
        aprobador: null,
        motivoAprobacion: null,
        tieneRemito: false,
        incidenciasPendientes: 0,
        ordenes: [{ id: orden.id, numeroOrden: orden.numeroOrden, estado: 'COMPLETADA', cerrable: false }],
        lineas: [
          {
            varianteId: ambar!.id,
            lineaOrdenId: orden.lineas[0]!.id,
            cantidadSolicitada: 10,
            cantidadRemito: 10,
            cantidadRecibida: 10,
            diferencia: 0,
            faltante: 0,
            incidencia: false,
            resolucion: null,
          },
        ],
        movimientos: [{ tipo: 'ENTRADA_COMPRA', cantidad: 10, varianteId: ambar!.id, usuario: 'deposito' }],
      });
      expect(await compras.stockDe(ambar!.id)).toEqual({ disponible: 10, pendiente: 0 });
      const guardada = await compras.obtenerOrden(orden.id);
      expect(guardada.estado).toBe('COMPLETADA');
      expect(guardada.lineas[0]).toMatchObject({ cantidadRecibida: 10, cantidadConsumida: 10, cantidadPendiente: 0 });
    });

    it('registra un remito contra dos órdenes y actualiza el estado de cada una', async () => {
      const [ambar, verde] = await compras.crearProducto('CRI-077');
      const primera = await compras.crearOrden([[ambar!, 10]]);
      const segunda = await compras.crearOrden([[ambar!, 20], [verde!, 5]]);
      const { body } = await registrar(
        recepcion(compras.proveedorId, [primera, segunda], [
          lineaDeOrden(primera.lineas[0]!),
          lineaDeOrden(segunda.lineas[0]!, { remito: 12 }),
        ]),
      ).expect(201);
      expect(body.datos.ordenes).toEqual([
        expect.objectContaining({ id: primera.id, estado: 'COMPLETADA' }),
        expect.objectContaining({ id: segunda.id, estado: 'PARCIALMENTE_RECIBIDA', cerrable: true }),
      ]);
      // La misma variante en dos órdenes: 22 recibidas y 8 pendientes en la segunda
      expect(await compras.stockDe(ambar!.id)).toEqual({ disponible: 22, pendiente: 8 });
    });

    it('RNS-REC-08: divide un ítem por estado, con la cantidad del remito en la línea conforme', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const [linea] = orden.lineas;
      const enOtra = await registrar(
        recepcion(compras.proveedorId, [orden], [
          lineaDeOrden(linea!, { remito: 8 }),
          lineaDeOrden(linea!, { remito: 2, estado: 'DANADO' }),
        ]),
      ).expect(409);
      expect(enOtra.body.campos).toEqual({ 'lineas.1.cantidadRemito': 'RECEPCION_REMITO_EN_OTRA_LINEA' });

      const { body } = await registrar(
        recepcion(compras.proveedorId, [orden], [
          lineaDeOrden(linea!, { remito: 10, recibida: 7 }),
          lineaDeOrden(linea!, { remito: 0, recibida: 2, estado: 'DANADO' }),
        ]),
      ).expect(201);
      // Falta 1 según el remito: 10 declaradas, 7 conformes y 2 dañadas
      expect(body.datos.incidenciasPendientes).toBe(2);
      expect(body.datos.lineas).toEqual([
        expect.objectContaining({ estadoProducto: 'CONFORME', cantidadRemito: 10, faltante: 1, incidencia: true }),
        expect.objectContaining({ estadoProducto: 'DANADO', cantidadRemito: 0, faltante: 0, incidencia: true }),
      ]);
      // Reemplaza RNS-REC-03: solo las conformes entran al stock
      expect(await compras.stockDe(ambar!.id)).toEqual({ disponible: 7, pendiente: 3 });
      const guardada = await compras.obtenerOrden(orden.id);
      expect(guardada.estado).toBe('PARCIALMENTE_RECIBIDA');
      expect(guardada.lineas[0]).toMatchObject({ cantidadRecibida: 7, cantidadConsumida: 10 });
    });

    it('RNS-REC-08: sin unidades conformes, la cantidad del remito va en la primera línea no conforme', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const { body } = await registrar(
        recepcion(compras.proveedorId, [orden], [
          lineaDeOrden(orden.lineas[0]!, { remito: 10, recibida: 6, estado: 'DANADO' }),
          lineaDeOrden(orden.lineas[0]!, { remito: 0, recibida: 3, estado: 'INCORRECTO' }),
        ]),
      ).expect(201);
      expect(body.datos.lineas.map((l: { faltante: number }) => l.faltante)).toEqual([1, 0]);
      expect(body.datos.movimientos).toEqual([]);
      expect(body.datos.ordenes[0].estado).toBe('PARCIALMENTE_RECIBIDA');
      expect(await compras.stockDe(ambar!.id)).toEqual({ disponible: 0, pendiente: 10 });
    });

    it('no repite la misma combinación de ítem y estado', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const linea = lineaDeOrden(orden.lineas[0]!, { remito: 5 });
      const { body } = await registrar(recepcion(compras.proveedorId, [orden], [linea, linea])).expect(409);
      expect(body.campos).toEqual({ 'lineas.1.estadoProducto': 'RECEPCION_LINEA_REPETIDA' });
    });

    it('RNS-REC-05: exige la observación en las líneas no conformes', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const { body } = await registrar(
        recepcion(compras.proveedorId, [orden], [
          lineaDeOrden(orden.lineas[0]!, { estado: 'INCORRECTO', observacion: null }),
        ]),
      ).expect(400);
      expect(body).toMatchObject({ code: 'VALIDACION', campos: { 'lineas.0.observacion': 'REQUERIDO' } });
    });

    it('rechaza una línea sin cantidades', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const { body } = await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 0 })]),
      ).expect(409);
      expect(body.campos).toEqual({ 'lineas.0.cantidadRecibida': 'RECEPCION_LINEA_SIN_CANTIDAD' });
    });

    it('el número de remito es único por proveedor', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const [ajena] = await compras.crearProducto('BAZ-001', { proveedorId: compras.otroProveedorId });
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const deOtro = await compras.crearOrden([[ajena!, 10]], compras.otroProveedorId);
      const cuerpo = recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 4 })]);
      await registrar(cuerpo).expect(201);
      const { body } = await registrar(cuerpo).expect(409);
      expect(body.campos).toEqual({ numeroRemito: 'RECEPCION_REMITO_DUPLICADO' });
      await registrar(
        recepcion(compras.otroProveedorId, [deOtro], [lineaDeOrden(deOtro.lineas[0]!)]),
      ).expect(201);
    });

    it('rechaza una fecha futura y un proveedor inactivo', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const lineas = [lineaDeOrden(orden.lineas[0]!)];
      const futura = await registrar(
        recepcion(compras.proveedorId, [orden], lineas, { fechaRecepcion: sumarDias(diaEnArgentina(), 1) }),
      ).expect(409);
      expect(futura.body.campos).toEqual({ fechaRecepcion: 'RECEPCION_FECHA_FUTURA' });

      const em = contexto.orm.em.fork();
      (await em.findOneOrFail(Proveedor, compras.proveedorId)).activo = false;
      await em.flush();
      const inactivo = await registrar(recepcion(compras.proveedorId, [orden], lineas)).expect(409);
      expect(inactivo.body.campos).toEqual({ proveedorId: 'RECEPCION_PROVEEDOR_NO_DISPONIBLE' });
    });

    it('rechaza órdenes de otro proveedor, de servicios, sin cantidad por consumir o sin líneas en el remito', async () => {
      const [ambar, verde] = await compras.crearProducto('CRI-077');
      const [servicio] = await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' });
      const [ajena] = await compras.crearProducto('BAZ-001', { proveedorId: compras.otroProveedorId });
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const deServicio = await compras.crearOrden([[servicio!, 10]]);
      const deOtro = await compras.crearOrden([[ajena!, 10]], compras.otroProveedorId);
      const completa = await compras.crearOrden([[verde!, 10]]);
      await registrar(
        recepcion(compras.proveedorId, [completa], [lineaDeOrden(completa.lineas[0]!)], { numeroRemito: 'R-1' }),
      ).expect(201);

      for (const rechazada of [deServicio, deOtro, completa]) {
        const { body } = await registrar(
          recepcion(compras.proveedorId, [rechazada], [lineaDeOrden(rechazada.lineas[0]!)]),
        ).expect(409);
        expect(body.campos).toEqual({ 'ordenIds.0': 'RECEPCION_ORDEN_NO_DISPONIBLE' });
      }
      const otra = await compras.crearOrden([[verde!, 10]]);
      const sinLineas = await registrar(
        recepcion(compras.proveedorId, [orden, otra], [lineaDeOrden(orden.lineas[0]!)]),
      ).expect(409);
      expect(sinLineas.body.campos).toEqual({ 'ordenIds.1': 'RECEPCION_ORDEN_SIN_LINEAS' });
      const ajenaALaOrden = await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(otra.lineas[0]!)]),
      ).expect(409);
      expect(ajenaALaOrden.body.campos).toEqual({ 'lineas.0.lineaOrdenId': 'RECEPCION_LINEA_ORDEN_INVALIDA' });
    });

    it('exige el permiso recepciones:registrar', async () => {
      const otro = await compras.sesion('vendedor', ['ventas:registrar']);
      await registrar(recepcion(compras.proveedorId, [], [lineaDeVariante(1)]), otro).expect(403);
      await consultar('', {}, otro).expect(403);
    });
  });

  describe('Sin orden', () => {
    it('sin compras:registrar-sin-orden exige al menos una orden', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const { body } = await registrar(recepcion(compras.proveedorId, [], [lineaDeVariante(ambar!.id)])).expect(409);
      expect(body.campos).toEqual({ ordenIds: 'RECEPCION_SIN_ORDEN_NO_PERMITIDA' });
    });

    it('con el permiso se registra sin controlar la tolerancia, aunque no pueda aprobarlas', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const encargado = await compras.sesion('encargado', ['recepciones:registrar', 'compras:registrar-sin-orden']);
      const { body } = await registrar(
        recepcion(compras.proveedorId, [], [lineaDeVariante(ambar!.id)]),
        encargado,
      ).expect(201);
      expect(body.datos).toMatchObject({ ordenes: [], aprobador: null });
      expect(body.datos.lineas[0]).toMatchObject({ lineaOrdenId: null, numeroOrden: null, cantidadSolicitada: 0 });
      expect((await compras.stockDe(ambar!.id)).disponible).toBe(10);
    });

    it('rechaza una variante inactiva, de un servicio o de otro proveedor', async () => {
      const [servicio] = await compras.crearProducto('FLE-001', { tipo: 'SERVICIO' });
      const [ajena] = await compras.crearProducto('BAZ-001', { proveedorId: compras.otroProveedorId });
      for (const id of [servicio!.id, ajena!.id, 999_999]) {
        const { body } = await registrar(
          recepcion(compras.proveedorId, [], [lineaDeVariante(id)]),
          gerente,
        ).expect(409);
        expect(body.campos).toEqual({ 'lineas.0.varianteId': 'RECEPCION_VARIANTE_NO_DISPONIBLE' });
      }
    });

    it('no admite recibir más de lo que dice el remito', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const { body } = await registrar(
        recepcion(compras.proveedorId, [], [lineaDeVariante(ambar!.id, { remito: 10, recibida: 11 })]),
        gerente,
      ).expect(409);
      expect(body.campos).toEqual({ 'lineas.0.cantidadRecibida': 'RECEPCION_SOBRANTE_NO_ADMITIDO' });
    });
  });

  describe('Tolerancia de cantidad', () => {
    it('dentro de la tolerancia se registra sin aprobación', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 48]]);
      await compras.fijarTolerancia(5);
      const { body } = await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 50 })], {
          motivoAprobacion: 'No corresponde.',
        }),
      ).expect(201);
      // Sin tolerancia superada, el motivo no se guarda
      expect(body.datos).toMatchObject({ motivoAprobacion: null, aprobador: null });
      expect(body.datos.ordenes[0].estado).toBe('COMPLETADA');
    });

    it('superada sin permiso, informa cada línea con su máximo y su exceso y no registra nada', async () => {
      const [ambar, verde] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 48], [verde!, 10]]);
      await compras.fijarTolerancia(5);
      const { body } = await registrar(
        recepcion(
          compras.proveedorId,
          [orden],
          [lineaDeOrden(orden.lineas[0]!, { remito: 54 }), lineaDeOrden(orden.lineas[1]!, { remito: 10 })],
          { motivoAprobacion: 'Sin permiso para aprobar.' },
        ),
      ).expect(409);
      expect(body).toMatchObject({
        code: 'RECEPCION_TOLERANCIA_SUPERADA',
        campos: { 'lineas.0.cantidadRemito': 'RECEPCION_TOLERANCIA_SUPERADA' },
        excesos: [{ campo: 'lineas.0.cantidadRemito', maximo: 50, exceso: 4 }],
      });
      const em = contexto.orm.em.fork();
      expect(await em.count(RecepcionMercaderia, {})).toBe(0);
      expect(await em.count(MovimientoStock, {})).toBe(0);
    });

    it('superada con permiso exige el motivo y guarda quién la aprobó', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const cuerpo = recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 12 })]);
      const sinMotivo = await registrar(cuerpo, gerente).expect(409);
      expect(sinMotivo.body).toMatchObject({
        campos: { motivoAprobacion: 'RECEPCION_MOTIVO_APROBACION_REQUERIDO' },
        excesos: [{ maximo: 10, exceso: 2 }],
      });
      const { body } = await registrar({ ...cuerpo, motivoAprobacion: 'Reposición aceptada.' }, gerente).expect(201);
      expect(body.datos).toMatchObject({
        aprobador: 'gerente',
        motivoAprobacion: 'Reposición aceptada.',
        fechaAprobacion: expect.any(String),
      });
      expect((await compras.stockDe(ambar!.id)).disponible).toBe(12);
    });

    it('el máximo descuenta lo consumido por otros remitos', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 7 })]),
      ).expect(201);
      const { body } = await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 4 })], {
          numeroRemito: 'R-2',
        }),
      ).expect(409);
      expect(body.excesos).toEqual([{ campo: 'lineas.0.cantidadRemito', maximo: 3, exceso: 1 }]);
    });

    it('RNS-REC-04: una variante que no figura en las órdenes supera siempre la tolerancia', async () => {
      const [ambar, verde] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const cuerpo = recepcion(compras.proveedorId, [orden], [
        lineaDeOrden(orden.lineas[0]!),
        lineaDeVariante(verde!.id, { remito: 3 }),
      ]);
      const { body } = await registrar(cuerpo).expect(409);
      expect(body.excesos).toEqual([{ campo: 'lineas.1.cantidadRemito', maximo: 0, exceso: 3 }]);

      const aprobada = await registrar({ ...cuerpo, motivoAprobacion: 'Se acepta el cambio.' }, gerente).expect(201);
      expect(aprobada.body.datos.lineas[1]).toMatchObject({ lineaOrdenId: null, cantidadSolicitada: 0 });
      expect((await compras.stockDe(verde!.id)).disponible).toBe(3);

      const enOrden = await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeVariante(ambar!.id)], { numeroRemito: 'R-2' }),
        gerente,
      ).expect(409);
      expect(enOrden.body.code).toMatch(/^RECEPCION_(ORDEN_NO_DISPONIBLE|VARIANTE_EN_ORDEN)$/);
    });

    it('rechaza como fuera de las órdenes una variante que figura en ellas', async () => {
      const [ambar, verde] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10], [verde!, 10]]);
      const { body } = await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!), lineaDeVariante(verde!.id)]),
        gerente,
      ).expect(409);
      expect(body.campos).toEqual({ 'lineas.1.varianteId': 'RECEPCION_VARIANTE_EN_ORDEN' });
    });

    it('un sobrante dentro de la tolerancia entra al stock y consume la orden', async () => {
      const [ambar, verde] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10], [verde!, 10]]);
      await compras.fijarTolerancia(20);
      await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 10, recibida: 12 })]),
      ).expect(201);
      expect((await compras.stockDe(ambar!.id)).disponible).toBe(12);
      const guardada = await compras.obtenerOrden(orden.id);
      expect(guardada.lineas[0]).toMatchObject({ cantidadRecibida: 12, cantidadConsumida: 12 });
    });

    it('un sobrante que supera la tolerancia no se registra, ni con el permiso para aprobarla', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const { body } = await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 10, recibida: 11 })], {
          motivoAprobacion: 'Se acepta.',
        }),
        gerente,
      ).expect(409);
      expect(body.campos).toEqual({ 'lineas.0.cantidadRecibida': 'RECEPCION_SOBRANTE_NO_ADMITIDO' });
    });
  });

  describe('Concurrencia', () => {
    it('dos recepciones simultáneas no consumen dos veces la misma línea', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const respuestas = await Promise.all(
        ['R-1', 'R-2'].map((numeroRemito) =>
          registrar(
            recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 6 })], { numeroRemito }),
          ),
        ),
      );
      expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
      const rechazada = respuestas.find((r) => r.status === 409)!;
      expect(rechazada.body.excesos).toEqual([{ campo: 'lineas.0.cantidadRemito', maximo: 4, exceso: 2 }]);
      expect(await compras.stockDe(ambar!.id)).toEqual({ disponible: 6, pendiente: 4 });
    });

    it('dos recepciones simultáneas que caben en la línea suman las dos', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      const respuestas = await Promise.all(
        ['R-1', 'R-2'].map((numeroRemito) =>
          registrar(
            recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { remito: 5 })], { numeroRemito }),
          ),
        ),
      );
      expect(respuestas.map((r) => r.status)).toEqual([201, 201]);
      const guardada = await compras.obtenerOrden(orden.id);
      expect(guardada.estado).toBe('COMPLETADA');
      expect(guardada.lineas[0]).toMatchObject({ cantidadRecibida: 10, cantidadConsumida: 10 });
    });
  });

  describe('Efectos en otros módulos', () => {
    it('una orden con recepciones no se cancela, aunque todavía no se haya recibido nada conforme', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const orden = await compras.crearOrden([[ambar!, 10]]);
      await registrar(
        recepcion(compras.proveedorId, [orden], [lineaDeOrden(orden.lineas[0]!, { estado: 'DANADO' })]),
      ).expect(201);
      await request(contexto.app)
        .post(`/api/ordenes-compra/${orden.id}/cancelar`)
        .set('Cookie', compras.compras)
        .expect(409);
    });

    it('el proveedor, la variante y el producto recibidos quedan en uso', async () => {
      const [ambar, verde] = await compras.crearProducto('CRI-077');
      await registrar(recepcion(compras.proveedorId, [], [lineaDeVariante(ambar!.id)]), gerente).expect(201);
      await contexto.enContexto(async () => {
        expect(await estaEnUso('proveedor', compras.proveedorId)).toBe(true);
        expect(await estaEnUso('variante', ambar!.id)).toBe(true);
        expect(await estaEnUso('variante', verde!.id)).toBe(false);
      });
    });
  });

  describe('Consulta', () => {
    it('lista con filtros por proveedor, fechas, incidencias pendientes y búsqueda', async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const [ajena] = await compras.crearProducto('BAZ-001', { proveedorId: compras.otroProveedorId });
      const ayer = sumarDias(diaEnArgentina(), -1);
      await registrar(
        recepcion(compras.proveedorId, [], [lineaDeVariante(ambar!.id)], { numeroRemito: 'A-1', fechaRecepcion: ayer }),
        gerente,
      ).expect(201);
      await registrar(
        recepcion(compras.proveedorId, [], [lineaDeVariante(ambar!.id, { remito: 10, recibida: 9 })], {
          numeroRemito: 'A-2',
        }),
        gerente,
      ).expect(201);
      await registrar(
        recepcion(compras.otroProveedorId, [], [lineaDeVariante(ajena!.id, { estado: 'DANADO' })], {
          numeroRemito: 'B-1',
        }),
        gerente,
      ).expect(201);

      const remitos = async (query: object) =>
        (await consultar('', query).expect(200)).body.datos.map((r: { numeroRemito: string }) => r.numeroRemito);
      expect(await remitos({})).toEqual(['B-1', 'A-2', 'A-1']);
      expect(await remitos({ proveedorId: compras.proveedorId })).toEqual(['A-2', 'A-1']);
      expect(await remitos({ hasta: ayer })).toEqual(['A-1']);
      expect(await remitos({ desde: diaEnArgentina() })).toEqual(['B-1', 'A-2']);
      expect(await remitos({ conIncidencias: true })).toEqual(['B-1', 'A-2']);
      expect(await remitos({ q: 'Rigolleau' })).toEqual(['A-2', 'A-1']);

      const { body } = await consultar('', { q: 'A-2' }).expect(200);
      expect(body.datos[0]).toMatchObject({ unidadesRecibidas: 9, incidenciasPendientes: 1, receptor: 'gerente' });
    });

    it('responde 404 ante una recepción inexistente', async () => {
      await consultar('/999999').expect(404);
    });
  });

  describe('Archivo del remito', () => {
    const registrada = async () => {
      const [ambar] = await compras.crearProducto('CRI-077');
      const { body } = await registrar(
        recepcion(compras.proveedorId, [], [lineaDeVariante(ambar!.id)]),
        gerente,
      ).expect(201);
      return body.datos.id as number;
    };
    const adjuntar = (id: number, contenido: Buffer, tipo = 'application/pdf') =>
      request(contexto.app)
        .post(`${RUTA}/${id}/remito`)
        .set('Cookie', deposito)
        .set('Content-Type', tipo)
        .send(contenido);

    it('se adjunta una sola vez y se descarga', async () => {
      const id = await registrada();
      await consultar(`/${id}/remito/archivo`).expect(404);
      const { body } = await adjuntar(id, PDF).expect(201);
      expect(body.datos.tieneRemito).toBe(true);

      const archivo = await consultar(`/${id}/remito/archivo`)
        .buffer(true)
        .parse((respuesta, listo) => {
          const partes: Buffer[] = [];
          respuesta.on('data', (parte: Buffer) => partes.push(parte));
          respuesta.on('end', () => listo(null, Buffer.concat(partes)));
        })
        .expect(200);
      expect(archivo.headers['content-type']).toContain('application/pdf');
      expect(archivo.headers['content-disposition']).toBe('attachment; filename="remito-0001-00004521.pdf"');
      expect(archivo.body).toEqual(PDF);

      const repetido = await adjuntar(id, PDF).expect(409);
      expect(repetido.body.code).toBe('RECEPCION_REMITO_YA_ADJUNTO');
    });

    it('valida el formato por el contenido', async () => {
      const id = await registrada();
      const { body } = await adjuntar(id, Buffer.from('no es un PDF')).expect(409);
      expect(body.code).toBe('RECEPCION_REMITO_FORMATO');
      // Una imagen declarada como PDF se acepta con su tipo real
      const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpg-de-prueba')]);
      await adjuntar(id, jpg).expect(201);
      const archivo = await consultar(`/${id}/remito/archivo`).expect(200);
      expect(archivo.headers['content-type']).toContain('image/jpeg');
    });

    it('rechaza un archivo de más de 10 MB', async () => {
      const id = await registrada();
      const grande = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]);
      await adjuntar(id, grande).expect(413);
    });
  });
});
