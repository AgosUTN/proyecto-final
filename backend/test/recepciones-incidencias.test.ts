import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { lineaDeOrden, lineaDeVariante, prepararCompras, recepcion, type Compras, type OrdenDePrueba } from './apoyo/compras';
import { usarContextoDePrueba } from './apoyo/contexto';

const RUTA = '/api/recepciones';

interface Linea {
  id: number;
  estadoProducto: string;
  resolucionesPermitidas: string[];
}

describe('Incidencias de las recepciones', () => {
  const contexto = usarContextoDePrueba();
  let compras: Compras;
  let deposito: string[];
  let gerente: string[];
  let encargado: string[];
  let varianteId: number;
  let orden: OrdenDePrueba;

  beforeEach(async () => {
    compras = await prepararCompras(contexto);
    deposito = await compras.sesion('deposito', ['recepciones:registrar']);
    gerente = await compras.sesion('gerente', ['recepciones:registrar', 'compras:registrar-sin-orden']);
    encargado = await compras.sesion('encargado', ['recepciones:resolver']);
    const [ambar] = await compras.crearProducto('CRI-077');
    varianteId = ambar!.id;
    orden = await compras.crearOrden([[ambar!, 10]]);
  });

  const registrar = async (lineas: object[], numeroRemito = 'R-1', ordenes = [orden], cookie = deposito) => {
    const { body } = await request(contexto.app)
      .post(RUTA)
      .set('Cookie', cookie)
      .send(recepcion(compras.proveedorId, ordenes, lineas, { numeroRemito }))
      .expect(201);
    return body.datos as { id: number; lineas: Linea[] };
  };
  const resolver = (lineaId: number, body: object, cookie = encargado) =>
    request(contexto.app).post(`${RUTA}/lineas/${lineaId}/resolucion`).set('Cookie', cookie).send(body);
  const incidencias = (query: object = {}) =>
    request(contexto.app).get(`${RUTA}/incidencias`).set('Cookie', encargado).query(query);
  const porRecibir = async () =>
    (
      await request(contexto.app)
        .get(`${RUTA}/ordenes-por-recibir`)
        .set('Cookie', deposito)
        .query({ proveedorId: compras.proveedorId })
        .expect(200)
    ).body.datos;

  const manana = () => sumarDias(diaEnArgentina(), 1);
  /** 10 según el remito: 7 conformes, 2 dañadas y 1 faltante. */
  const conDanadoYFaltante = async () => {
    const guardada = await registrar([
      lineaDeOrden(orden.lineas[0]!, { remito: 10, recibida: 7 }),
      lineaDeOrden(orden.lineas[0]!, { remito: 0, recibida: 2, estado: 'DANADO' }),
    ]);
    return { recepcionId: guardada.id, conforme: guardada.lineas[0]!, danada: guardada.lineas[1]! };
  };

  describe('GET /api/recepciones/incidencias', () => {
    it('lista las líneas no conformes y los faltantes sin resolver, con su recepción, su orden y su variante', async () => {
      const { recepcionId, conforme, danada } = await conDanadoYFaltante();
      const { body } = await incidencias({ direccion: 'asc' }).expect(200);
      expect(body.total).toBe(2);
      expect(body.datos).toEqual([
        expect.objectContaining({
          lineaId: conforme.id,
          recepcionId,
          numeroRemito: 'R-1',
          proveedorId: compras.proveedorId,
          orden: { id: orden.id, numeroOrden: orden.numeroOrden, estado: 'PARCIALMENTE_RECIBIDA', cerrable: true },
          varianteId,
          estadoProducto: 'CONFORME',
          cantidadRemito: 10,
          noConformes: 0,
          faltante: 1,
          resolucionesPermitidas: ['ESPERAR_REPOSICION', 'NOTA_CREDITO_PROVEEDOR', 'ACEPTADO'],
        }),
        expect.objectContaining({
          lineaId: danada.id,
          estadoProducto: 'DANADO',
          noConformes: 2,
          faltante: 0,
          observacion: 'Pico astillado',
          resolucionesPermitidas: [
            'ACEPTADO',
            'NOTA_CREDITO_PROVEEDOR',
            'DEVOLUCION_AL_PROVEEDOR',
            'ESPERAR_REPOSICION',
          ],
        }),
      ]);
    });

    it('filtra por proveedor y por recepción, y omite las resueltas y las conformes completas', async () => {
      await registrar([lineaDeVariante(varianteId)], 'COMPLETA', [], gerente);
      const { recepcionId, danada } = await conDanadoYFaltante();
      const otra = await registrar([lineaDeVariante(varianteId, { estado: 'INCORRECTO' })], 'R-2', [], gerente);
      expect((await incidencias({ proveedorId: compras.otroProveedorId }).expect(200)).body.total).toBe(0);
      expect((await incidencias({ proveedorId: compras.proveedorId }).expect(200)).body.total).toBe(3);
      const sinOrden = await incidencias({ recepcionId: otra.id }).expect(200);
      expect(sinOrden.body.datos).toEqual([expect.objectContaining({ numeroRemito: 'R-2', orden: null })]);

      await resolver(danada.id, { resolucion: 'NOTA_CREDITO_PROVEEDOR' }).expect(200);
      expect((await incidencias({ recepcionId }).expect(200)).body.total).toBe(1);
    });

    it('exige el permiso recepciones:resolver', async () => {
      const { danada } = await conDanadoYFaltante();
      await request(contexto.app).get(`${RUTA}/incidencias`).set('Cookie', deposito).expect(403);
      await resolver(danada.id, { resolucion: 'ACEPTADO' }, deposito).expect(403);
    });
  });

  describe('Resolución de una línea no conforme', () => {
    it('ACEPTADO ingresa las unidades al stock y las suma a lo recibido en la orden', async () => {
      const { danada } = await conDanadoYFaltante();
      const { body } = await resolver(danada.id, {
        resolucion: 'ACEPTADO',
        fechaEntregaComprometida: manana(),
        observacion: ' Se venden con descuento. ',
      }).expect(200);
      const resuelta = body.datos.lineas.find((l: Linea) => l.id === danada.id);
      expect(resuelta).toMatchObject({
        resolucion: 'ACEPTADO',
        fechaEntregaComprometida: null,
        observacionResolucion: 'Se venden con descuento.',
        usuarioResolucion: 'encargado',
        fechaResolucion: expect.any(String),
        resolucionesPermitidas: [],
      });
      expect(body.datos.movimientos).toHaveLength(2);
      expect(body.datos.movimientos[1]).toMatchObject({
        tipo: 'ENTRADA_COMPRA',
        cantidad: 2,
        lineaRecepcionId: danada.id,
        usuario: 'encargado',
      });
      expect(await compras.stockDe(varianteId)).toEqual({ disponible: 9, pendiente: 1 });
      const guardada = await compras.obtenerOrden(orden.id);
      expect(guardada.estado).toBe('PARCIALMENTE_RECIBIDA');
      expect(guardada.lineas[0]).toMatchObject({ cantidadRecibida: 9, cantidadConsumida: 10 });
    });

    it('ACEPTADO completa la orden cuando todas sus líneas alcanzan lo solicitado', async () => {
      const { lineas } = await registrar([lineaDeOrden(orden.lineas[0]!, { estado: 'INCORRECTO' })]);
      expect((await compras.obtenerOrden(orden.id)).estado).toBe('PARCIALMENTE_RECIBIDA');
      const { body } = await resolver(lineas[0]!.id, { resolucion: 'ACEPTADO' }).expect(200);
      expect(body.datos.ordenes[0].estado).toBe('COMPLETADA');
      expect(await compras.stockDe(varianteId)).toEqual({ disponible: 10, pendiente: 0 });
    });

    it('la nota de crédito y la devolución solo registran la resolución', async () => {
      for (const [indice, resolucion] of ['NOTA_CREDITO_PROVEEDOR', 'DEVOLUCION_AL_PROVEEDOR'].entries()) {
        const { lineas } = await registrar(
          [lineaDeOrden(orden.lineas[0]!, { remito: 5, estado: 'DANADO' })],
          `R-${indice}`,
        );
        const { body } = await resolver(lineas[0]!.id, { resolucion }).expect(200);
        expect(body.datos.lineas[0].resolucion).toBe(resolucion);
        expect(body.datos.movimientos).toEqual([]);
      }
      expect((await compras.stockDe(varianteId)).disponible).toBe(0);
      // No liberan lo consumido: la orden se cierra con faltante
      expect((await compras.obtenerOrden(orden.id)).lineas[0].cantidadConsumida).toBe(10);
      expect(await porRecibir()).toEqual([]);
    });

    it('una sola resolución cubre las no conformes y el faltante de un ítem sin conformes', async () => {
      const { lineas } = await registrar([
        lineaDeOrden(orden.lineas[0]!, { remito: 10, recibida: 6, estado: 'DANADO' }),
      ]);
      await resolver(lineas[0]!.id, {
        resolucion: 'ESPERAR_REPOSICION',
        fechaEntregaComprometida: manana(),
      }).expect(200);
      // Libera las 6 dañadas y las 4 que faltaron
      expect((await compras.obtenerOrden(orden.id)).lineas[0].cantidadConsumida).toBe(0);
      expect((await incidencias().expect(200)).body.total).toBe(0);
    });
  });

  describe('Resolución de un faltante', () => {
    it('ACEPTADO acepta la diferencia y no ingresa nada al stock', async () => {
      const { conforme } = await conDanadoYFaltante();
      const { body } = await resolver(conforme.id, { resolucion: 'ACEPTADO' }).expect(200);
      expect(body.datos.movimientos).toHaveLength(1);
      expect((await compras.stockDe(varianteId)).disponible).toBe(7);
      expect((await compras.obtenerOrden(orden.id)).lineas[0]).toMatchObject({
        cantidadRecibida: 7,
        cantidadConsumida: 10,
      });
    });

    it('no admite la devolución al proveedor', async () => {
      const { conforme } = await conDanadoYFaltante();
      const { body } = await resolver(conforme.id, { resolucion: 'DEVOLUCION_AL_PROVEEDOR' }).expect(409);
      expect(body.campos).toEqual({ resolucion: 'RECEPCION_RESOLUCION_NO_PERMITIDA' });
    });
  });

  describe('Esperar la reposición', () => {
    it('libera lo no recibido y un nuevo remito lo consume hasta completar la orden', async () => {
      const { conforme, danada } = await conDanadoYFaltante();
      expect(await porRecibir()).toEqual([]);

      const espera = { resolucion: 'ESPERAR_REPOSICION', fechaEntregaComprometida: manana() };
      await resolver(danada.id, espera).expect(200);
      expect((await porRecibir())[0].lineas[0]).toMatchObject({ cantidadConsumida: 8, pendiente: 2 });
      const { body } = await resolver(conforme.id, espera).expect(200);
      expect(body.datos.lineas[0].fechaEntregaComprometida).toBe(manana());
      expect((await porRecibir())[0].lineas[0]).toMatchObject({ cantidadConsumida: 7, pendiente: 3, maximo: 3 });
      // No cambia el stock ni el estado de la orden
      expect(await compras.stockDe(varianteId)).toEqual({ disponible: 7, pendiente: 3 });

      await registrar([lineaDeOrden(orden.lineas[0]!, { remito: 3 })], 'R-2');
      expect(await compras.stockDe(varianteId)).toEqual({ disponible: 10, pendiente: 0 });
      const guardada = await compras.obtenerOrden(orden.id);
      expect(guardada.estado).toBe('COMPLETADA');
      expect(guardada.lineas[0]).toMatchObject({ cantidadRecibida: 10, cantidadConsumida: 10 });
    });

    it('exige una fecha comprometida no anterior al día de la resolución', async () => {
      const { danada } = await conDanadoYFaltante();
      const sinFecha = await resolver(danada.id, { resolucion: 'ESPERAR_REPOSICION' }).expect(400);
      expect(sinFecha.body.campos).toEqual({ fechaEntregaComprometida: 'REQUERIDO' });
      const anterior = await resolver(danada.id, {
        resolucion: 'ESPERAR_REPOSICION',
        fechaEntregaComprometida: sumarDias(diaEnArgentina(), -1),
      }).expect(409);
      expect(anterior.body.campos).toEqual({ fechaEntregaComprometida: 'RECEPCION_FECHA_COMPROMETIDA_ANTERIOR' });
      await resolver(danada.id, {
        resolucion: 'ESPERAR_REPOSICION',
        fechaEntregaComprometida: diaEnArgentina(),
      }).expect(200);
    });

    it('no se espera la reposición de una orden cerrada con faltante, que conserva su estado al aceptar', async () => {
      const { danada } = await conDanadoYFaltante();
      await request(contexto.app)
        .post(`/api/ordenes-compra/${orden.id}/cerrar-con-faltante`)
        .set('Cookie', compras.compras)
        .send({ motivo: 'El proveedor no repone.' })
        .expect(200);
      const { body } = await resolver(danada.id, {
        resolucion: 'ESPERAR_REPOSICION',
        fechaEntregaComprometida: manana(),
      }).expect(409);
      expect(body.campos).toEqual({ resolucion: 'RECEPCION_ORDEN_CERRADA' });
      await resolver(danada.id, { resolucion: 'ACEPTADO' }).expect(200);
      expect((await compras.obtenerOrden(orden.id)).estado).toBe('COMPLETADA_CON_FALTANTE');
    });
  });

  describe('Una sola resolución', () => {
    it('rechaza resolver dos veces la misma línea', async () => {
      const { danada } = await conDanadoYFaltante();
      await resolver(danada.id, { resolucion: 'DEVOLUCION_AL_PROVEEDOR' }).expect(200);
      const { body } = await resolver(danada.id, { resolucion: 'ACEPTADO' }).expect(409);
      expect(body.code).toBe('RECEPCION_LINEA_RESUELTA');
      expect((await compras.stockDe(varianteId)).disponible).toBe(7);
    });

    it('dos resoluciones simultáneas ingresan las unidades una sola vez', async () => {
      const { danada } = await conDanadoYFaltante();
      const respuestas = await Promise.all([1, 2].map(() => resolver(danada.id, { resolucion: 'ACEPTADO' })));
      expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
      expect((await compras.stockDe(varianteId)).disponible).toBe(9);
    });

    it('rechaza una línea sin incidencia y responde 404 ante una inexistente', async () => {
      const { lineas } = await registrar([lineaDeOrden(orden.lineas[0]!)]);
      const { body } = await resolver(lineas[0]!.id, { resolucion: 'ACEPTADO' }).expect(409);
      expect(body.code).toBe('RECEPCION_LINEA_SIN_INCIDENCIA');
      await resolver(999_999, { resolucion: 'ACEPTADO' }).expect(404);
    });
  });
});
