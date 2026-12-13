import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Archivo } from '../src/modules/archivos/archivo.entity';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { Categoria } from '../src/modules/categorias/categoria.entity';
import { CondicionPago } from '../src/modules/condiciones-pago/condicion-pago.entity';
import { datosFiscalesService } from '../src/modules/datos-fiscales/datos-fiscales.service';
import { LineaOrdenCompra } from '../src/modules/ordenes-compra/linea-orden-compra.entity';
import { EstadoOrdenCompra, OrdenCompra } from '../src/modules/ordenes-compra/orden-compra.entity';
import { ordenesCompraService } from '../src/modules/ordenes-compra/ordenes-compra.service';
import { Producto } from '../src/modules/productos/producto.entity';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { StockDisponible } from '../src/modules/stock/stock-disponible.entity';
import { estaEnUso } from '../src/shared/db/uso';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';
import { textoDelPdf } from './apoyo/pdf';
import { cambiarFiscales } from './apoyo/ventas';

const RUTA = '/api/ordenes-compra';

/** Permite forzar el número de la próxima orden, para reproducir dos altas simultáneas con el mismo número. */
const numeracion = vi.hoisted(() => ({ forzado: null as string | null }));
vi.mock('../src/modules/ordenes-compra/ordenes-compra.numero', async (original) => {
  const real = await original<typeof import('../src/modules/ordenes-compra/ordenes-compra.numero')>();
  return {
    ...real,
    siguienteNumeroDeOrden: async (anio: number) => {
      const forzado = numeracion.forzado;
      numeracion.forzado = null;
      return forzado ?? real.siguienteNumeroDeOrden(anio);
    },
  };
});

interface Variante {
  id: number;
  codigoSku: string;
}

describe('Órdenes de compra', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];
  let categoriaId: number;
  let proveedorId: number;
  let otroProveedorId: number;
  let condicionId: number;

  beforeEach(async () => {
    numeracion.forzado = null;
    cookie = await sesionCon(contexto.orm, contexto.app, [
      'compras:gestionar',
      'productos:leer',
      'productos:editar',
      'precios:editar',
      'stock:leer',
    ]);
    const em = contexto.orm.em.fork();
    const categoria = em.create(Categoria, { nombre: 'Cristalería', descripcion: 'Copas y vasos.', padre: null });
    const datosProveedor = {
      email: 'ventas@proveedor.test',
      telefono: '011 4000-1234',
      metodosPago: 'TRANSFERENCIA',
      condicionTributaria: 'IVA',
    };
    const proveedor = em.create(Proveedor, {
      ...datosProveedor,
      razonSocial: 'Cristalería Rigolleau S.A.',
      cuit: '30712345671',
      plazoEntregaDias: 5,
      montoMinimoCompra: 0,
      tasaInteresMoraAnual: 3.5,
    } as never);
    const otro = em.create(Proveedor, {
      ...datosProveedor,
      razonSocial: 'Bazar Mayorista S.R.L.',
      cuit: '30500010912',
      plazoEntregaDias: 0,
      montoMinimoCompra: 0,
      tasaInteresMoraAnual: 0,
    } as never);
    const condicion = em.create(CondicionPago, {
      nombre: '3 cuotas a 30 días',
      cantidadCuotas: 3,
      diasPrimeraCuota: 30,
      diasEntreCuotas: 30,
    });
    await em.flush();
    categoriaId = categoria.id;
    proveedorId = proveedor.id;
    otroProveedorId = otro.id;
    condicionId = condicion.id;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', cookie);
  const crear = (body: object) => con(request(contexto.app).post(RUTA)).send(body);
  const obtener = (id: number) => con(request(contexto.app).get(`${RUTA}/${id}`));
  const listar = (query: Record<string, string | number> = {}) => con(request(contexto.app).get(RUTA)).query(query);
  const cancelar = (id: number) => con(request(contexto.app).post(`${RUTA}/${id}/cancelar`));
  const cerrar = (id: number, body: object) => con(request(contexto.app).post(`${RUTA}/${id}/cerrar-con-faltante`)).send(body);
  const elegibles = (query: Record<string, string | number>) =>
    con(request(contexto.app).get(`${RUTA}/variantes-elegibles`)).query(query);

  /** Producto activo con sus variantes activas: un bien con dos variantes o un servicio. */
  const crearProducto = async (
    opciones: {
      codigo: string;
      nombre?: string;
      tipo?: 'BIEN' | 'SERVICIO';
      proveedores?: number[];
      costo?: number;
      stockMinimo?: number;
    } = {
      codigo: 'CRI-077',
    },
  ) => {
    const comunes = {
      nombre: opciones.nombre ?? `Producto ${opciones.codigo}`,
      descripcion: 'Producto para las órdenes de compra.',
      codigoInterno: opciones.codigo,
      categoriaId,
      proveedorIds: opciones.proveedores ?? [proveedorId],
      costo: opciones.costo ?? 2100,
      usaToleranciaBase: true,
      toleranciaPrecioPorcentaje: null,
      toleranciaCantidadPorcentaje: null,
    };
    const body =
      opciones.tipo === 'SERVICIO'
        ? { ...comunes, tipo: 'SERVICIO' }
        : {
            ...comunes,
            tipo: 'BIEN',
            stockMinimo: opciones.stockMinimo ?? 0,
            pesoUnitario: null,
            tamanioPorCapacidad: false,
            precio: 4500,
            variantes: [
              { color: 'Ámbar', material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null },
              { color: 'Verde', material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null },
            ],
          };
    const { body: respuesta } = await con(request(contexto.app).post('/api/productos')).send(body).expect(201);
    const id = respuesta.datos.id as number;
    await activarProducto(id, true);
    return { id, variantes: respuesta.datos.variantes as Variante[] };
  };

  /** Activa o desactiva el producto y sus variantes sin pasar por las fotos (RNS-STK-03). */
  const activarProducto = async (id: number, activo: boolean) => {
    const em = contexto.orm.em.fork();
    const producto = await em.findOneOrFail(Producto, id, { populate: ['variantes'] });
    producto.activo = activo;
    for (const variante of producto.variantes) variante.activo = activo;
    await em.flush();
  };

  const linea = (varianteId: number, cantidadSolicitada = 10, precioUnitario = 2100) => ({
    varianteId,
    cantidadSolicitada,
    precioUnitario,
  });
  const orden = (lineas: object[], cambios: object = {}) => ({
    proveedorId,
    condicionPagoId: condicionId,
    observaciones: null,
    lineas,
    ...cambios,
  });

  /** Fija el stock disponible de una variante sin registrar movimientos. */
  const fijarStock = async (varianteId: number, cantidad: number) => {
    const em = contexto.orm.em.fork();
    const stock = await em.findOneOrFail(StockDisponible, { variante: varianteId });
    stock.cantidadDisponible = cantidad;
    await em.flush();
  };

  /** Cambia el estado y la cantidad recibida directamente, como lo harán las recepciones. */
  const simularRecepcion = async (ordenId: number, estado: EstadoOrdenCompra, recibidas: number[] = []) => {
    const em = contexto.orm.em.fork();
    const guardada = await em.findOneOrFail(OrdenCompra, ordenId, { populate: ['lineas'] });
    guardada.estado = estado;
    guardada.lineas.getItems().forEach((l, indice) => (l.cantidadRecibidaTotal = recibidas[indice] ?? 0));
    await em.flush();
  };

  describe('POST /api/ordenes-compra', () => {
    it('guarda la orden emitida, con su número, sus fechas, las copias y las líneas', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const { body } = await crear(
        orden([linea(variantes[0]!.id, 10, 2100), linea(variantes[1]!.id, 3, 1999.99)], {
          observaciones: '  Entregar por la mañana.  ',
        }),
      ).expect(201);

      const hoy = diaEnArgentina();
      expect(body.datos).toEqual({
        id: expect.any(Number),
        numeroOrden: `OC-${hoy.slice(0, 4)}-0001`,
        fechaEmision: hoy,
        fechaEntregaEstimada: sumarDias(hoy, 5),
        estado: 'ENVIADA',
        tipo: 'BIEN',
        proveedorId,
        proveedor: 'Cristalería Rigolleau S.A.',
        cuitProveedor: '30712345671',
        condicionPagoId: condicionId,
        condicionPago: '3 cuotas a 30 días',
        cantidadCuotas: 3,
        diasPrimeraCuota: 30,
        diasEntreCuotas: 30,
        tasaInteresMoraAnual: 3.5,
        montoTotal: 26999.97,
        observaciones: 'Entregar por la mañana.',
        usuarioEmision: 'prueba',
        motivoCierre: null,
        fechaCierre: null,
        lineas: [
          expect.objectContaining({
            varianteId: variantes[0]!.id,
            codigoSku: variantes[0]!.codigoSku,
            producto: 'Producto CRI-077',
            tipo: 'BIEN',
            color: 'Ámbar',
            cantidadSolicitada: 10,
            precioUnitario: 2100,
            subtotal: 21000,
            cantidadRecibida: 0,
            cantidadConsumida: 0,
            cantidadFacturada: 0,
            cantidadPendiente: 10,
          }),
          expect.objectContaining({
            varianteId: variantes[1]!.id,
            cantidadSolicitada: 3,
            precioUnitario: 1999.99,
            subtotal: 5999.97,
            cantidadPendiente: 3,
          }),
        ],
        recepciones: [],
        comprobantes: [],
      });
    });

    it('registra como emisor al usuario de la sesión', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      await crearUsuario(contexto.orm, { nombreUsuario: 'compras', permisos: ['compras:gestionar'] });
      const otraSesion = await iniciarSesion(contexto.app, 'compras');
      const { body } = await request(contexto.app)
        .post(RUTA)
        .set('Cookie', otraSesion)
        .send(orden([linea(variantes[0]!.id)]))
        .expect(201);
      expect(body.datos.usuarioEmision).toBe('compras');

      const guardada = await contexto.orm.em
        .fork()
        .findOneOrFail(OrdenCompra, body.datos.id, { populate: ['usuarioEmision'] });
      expect(guardada.usuarioEmision.nombreUsuario).toBe('compras');
      const { body: detalle } = await obtener(body.datos.id).expect(200);
      expect(detalle.datos.usuarioEmision).toBe('compras');
    });

    it('guarda una orden de servicios', async () => {
      const { variantes } = await crearProducto({ codigo: 'FLE-001', tipo: 'SERVICIO', costo: 15000 });
      const { body } = await crear(orden([linea(variantes[0]!.id, 1, 15000)])).expect(201);
      expect(body.datos).toMatchObject({ tipo: 'SERVICIO', montoTotal: 15000 });
      expect(body.datos.lineas[0]).toMatchObject({ tipo: 'SERVICIO', cantidadPendiente: 1 });
    });

    it('se audita su alta como ORDEN_COMPRA', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const { body } = await crear(orden([linea(variantes[0]!.id)])).expect(201);
      const registros = await contexto.orm.em
        .fork()
        .find(ObjetoAuditoria, { entidad: 'ORDEN_COMPRA', idEntidad: body.datos.id });
      expect(registros.length).toBeGreaterThan(0);
      expect(registros.every((r) => r.accion === 'ALTA')).toBe(true);
    });

    it('RNS-OC-09: rechaza un proveedor inactivo o inexistente', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const em = contexto.orm.em.fork();
      (await em.findOneOrFail(Proveedor, proveedorId)).activo = false;
      await em.flush();
      const inactivo = await crear(orden([linea(variantes[0]!.id)])).expect(409);
      expect(inactivo.body).toMatchObject({
        code: 'ORDEN_COMPRA_PROVEEDOR_NO_DISPONIBLE',
        campos: { proveedorId: 'ORDEN_COMPRA_PROVEEDOR_NO_DISPONIBLE' },
      });
      const inexistente = await crear(orden([linea(variantes[0]!.id)], { proveedorId: 999_999 })).expect(409);
      expect(inexistente.body.code).toBe('ORDEN_COMPRA_PROVEEDOR_NO_DISPONIBLE');
    });

    it('rechaza una condición de pago inactiva o inexistente', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const em = contexto.orm.em.fork();
      (await em.findOneOrFail(CondicionPago, condicionId)).activo = false;
      await em.flush();
      const inactiva = await crear(orden([linea(variantes[0]!.id)])).expect(409);
      expect(inactiva.body.campos).toEqual({ condicionPagoId: 'ORDEN_COMPRA_CONDICION_NO_DISPONIBLE' });
      const inexistente = await crear(orden([linea(variantes[0]!.id)], { condicionPagoId: 999_999 })).expect(409);
      expect(inexistente.body.code).toBe('ORDEN_COMPRA_CONDICION_NO_DISPONIBLE');
    });

    it('RNS-OC-09: rechaza un monto total menor que el monto mínimo de compra del proveedor', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const em = contexto.orm.em.fork();
      (await em.findOneOrFail(Proveedor, proveedorId)).montoMinimoCompra = 2_100_000; // $21.000, en centavos
      await em.flush();
      const { body } = await crear(orden([linea(variantes[0]!.id, 9, 2100)])).expect(409);
      expect(body).toMatchObject({ code: 'ORDEN_COMPRA_MONTO_MINIMO', campos: { lineas: 'ORDEN_COMPRA_MONTO_MINIMO' } });
      // Igual al mínimo se acepta
      await crear(orden([linea(variantes[0]!.id, 10, 2100)])).expect(201);
    });

    it('rechaza un monto total que no entra en un importe', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const { body } = await crear(orden([linea(variantes[0]!.id, 100_000, 1_000_000)])).expect(409);
      expect(body.campos).toEqual({ lineas: 'ORDEN_COMPRA_MONTO_EXCEDIDO' });
    });

    it('exige entre 1 y 100 líneas', async () => {
      const vacia = await crear(orden([])).expect(400);
      expect(vacia.body.campos).toEqual({ lineas: 'DEMASIADO_CORTO' });
      const lineas = Array.from({ length: 101 }, (_, indice) => linea(indice + 1));
      const excesiva = await crear(orden(lineas)).expect(400);
      expect(excesiva.body.campos).toEqual({ lineas: 'DEMASIADO_LARGO' });
    });

    it('exige cantidades enteras mayores que 0 y precios mayores que 0 con hasta dos decimales', async () => {
      const casos: [object, string, string][] = [
        [{ cantidadSolicitada: 0 }, 'lineas.0.cantidadSolicitada', 'FUERA_DE_RANGO'],
        [{ cantidadSolicitada: 1.5 }, 'lineas.0.cantidadSolicitada', 'FORMATO_INVALIDO'],
        [{ precioUnitario: 0 }, 'lineas.0.precioUnitario', 'FUERA_DE_RANGO'],
        [{ precioUnitario: 10.123 }, 'lineas.0.precioUnitario', 'FORMATO_INVALIDO'],
        [{ precioUnitario: null }, 'lineas.0.precioUnitario', 'REQUERIDO'],
      ];
      for (const [cambio, campo, codigo] of casos) {
        const { body } = await crear(orden([{ ...linea(1), ...cambio }])).expect(400);
        expect(body.campos).toEqual({ [campo]: codigo });
      }
    });

    it('valida las observaciones y los campos no declarados', async () => {
      const larga = await crear(orden([linea(1)], { observaciones: 'x'.repeat(1001) })).expect(400);
      expect(larga.body.campos).toEqual({ observaciones: 'DEMASIADO_LARGO' });
      const extra = await crear(orden([{ ...linea(1), fechaEntrega: '2026-12-31' }])).expect(400);
      expect(extra.body.campos).toEqual({ 'lineas.0.fechaEntrega': 'CAMPO_NO_PERMITIDO' });
    });

    it('rechaza una variante repetida en la orden', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const id = variantes[0]!.id;
      const { body } = await crear(orden([linea(id), linea(variantes[1]!.id), linea(id, 2)])).expect(409);
      expect(body).toMatchObject({
        code: 'ORDEN_COMPRA_VARIANTE_REPETIDA',
        campos: { 'lineas.2.varianteId': 'ORDEN_COMPRA_VARIANTE_REPETIDA' },
      });
    });

    it('rechaza variantes inexistentes, inactivas o de productos inactivos', async () => {
      const { id: productoId, variantes } = await crearProducto({ codigo: 'CRI-077' });
      const inexistente = await crear(orden([linea(variantes[0]!.id), linea(999_999)])).expect(409);
      expect(inexistente.body.campos).toEqual({ 'lineas.1.varianteId': 'ORDEN_COMPRA_VARIANTE_NO_DISPONIBLE' });

      await activarProducto(productoId, false);
      const inactiva = await crear(orden([linea(variantes[0]!.id)])).expect(409);
      expect(inactiva.body.campos).toEqual({ 'lineas.0.varianteId': 'ORDEN_COMPRA_VARIANTE_NO_DISPONIBLE' });
    });

    it('RNS-OC-10: rechaza una variante de un producto que no tiene al proveedor de la orden', async () => {
      const propio = await crearProducto({ codigo: 'CRI-077' });
      const ajeno = await crearProducto({ codigo: 'BAZ-001', proveedores: [otroProveedorId] });
      const { body } = await crear(orden([linea(propio.variantes[0]!.id), linea(ajeno.variantes[0]!.id)])).expect(409);
      expect(body.campos).toEqual({ 'lineas.1.varianteId': 'ORDEN_COMPRA_VARIANTE_DE_OTRO_PROVEEDOR' });
    });

    it('rechaza una orden con bienes y servicios', async () => {
      const bien = await crearProducto({ codigo: 'CRI-077' });
      const servicio = await crearProducto({ codigo: 'FLE-001', tipo: 'SERVICIO' });
      const { body } = await crear(
        orden([linea(servicio.variantes[0]!.id, 1), linea(bien.variantes[0]!.id), linea(bien.variantes[1]!.id)]),
      ).expect(409);
      expect(body).toMatchObject({
        code: 'ORDEN_COMPRA_TIPOS_MEZCLADOS',
        campos: { 'lineas.1.varianteId': 'ORDEN_COMPRA_TIPOS_MEZCLADOS' },
      });
    });

    it('exige el permiso compras:gestionar', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:leer', 'productos:leer'] });
      const sinPermiso = await iniciarSesion(contexto.app, 'vendedor');
      await request(contexto.app).post(RUTA).set('Cookie', sinPermiso).send(orden([linea(1)])).expect(403);
      await request(contexto.app).get(RUTA).set('Cookie', sinPermiso).expect(403);
    });
  });

  describe('Numeración', () => {
    it('asigna números correlativos dentro del año', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const anio = diaEnArgentina().slice(0, 4);
      const numeros: string[] = [];
      for (let i = 0; i < 3; i++) {
        numeros.push((await crear(orden([linea(variantes[0]!.id)])).expect(201)).body.datos.numeroOrden);
      }
      expect(numeros).toEqual([`OC-${anio}-0001`, `OC-${anio}-0002`, `OC-${anio}-0003`]);
    });

    it('vuelve a 0001 al cambiar el año y continúa la numeración de cada año', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T23:30:00-03:00') });
      cookie = await iniciarSesion(contexto.app);
      const diciembre = await crear(orden([linea(variantes[0]!.id)])).expect(201);
      expect(diciembre.body.datos).toMatchObject({ numeroOrden: 'OC-2026-0001', fechaEmision: '2026-12-31' });

      // Una hora después ya es 1 de enero en Argentina (03:30 en UTC)
      vi.setSystemTime(new Date('2027-01-01T00:30:00-03:00'));
      const enero = await crear(orden([linea(variantes[0]!.id)])).expect(201);
      expect(enero.body.datos).toMatchObject({
        numeroOrden: 'OC-2027-0001',
        fechaEmision: '2027-01-01',
        fechaEntregaEstimada: '2027-01-06',
      });
      const siguiente = await crear(orden([linea(variantes[0]!.id)])).expect(201);
      expect(siguiente.body.datos.numeroOrden).toBe('OC-2027-0002');
    });

    it('continúa después del correlativo 9999', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const anio = diaEnArgentina().slice(0, 4);
      const { body } = await crear(orden([linea(variantes[0]!.id)])).expect(201);
      const em = contexto.orm.em.fork();
      (await em.findOneOrFail(OrdenCompra, body.datos.id)).numeroOrden = `OC-${anio}-9999`;
      await em.flush();
      const siguiente = await crear(orden([linea(variantes[0]!.id)])).expect(201);
      expect(siguiente.body.datos.numeroOrden).toBe(`OC-${anio}-10000`);
    });

    it('reintenta con el número siguiente si otra alta tomó el mismo número', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const anio = diaEnArgentina().slice(0, 4);
      await crear(orden([linea(variantes[0]!.id)])).expect(201);
      // La segunda alta obtiene el número de la primera, como si las dos lo hubieran leído a la vez
      numeracion.forzado = `OC-${anio}-0001`;
      const { body } = await crear(orden([linea(variantes[1]!.id)])).expect(201);
      expect(body.datos.numeroOrden).toBe(`OC-${anio}-0002`);
      expect(await contexto.orm.em.fork().count(OrdenCompra, {})).toBe(2);
      expect(await contexto.orm.em.fork().count(LineaOrdenCompra, {})).toBe(2);
    });

    it('no repite números en altas simultáneas', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const respuestas = await Promise.all(
        Array.from({ length: 4 }, () => crear(orden([linea(variantes[0]!.id)]))),
      );
      expect(respuestas.map((r) => r.status)).toEqual([201, 201, 201, 201]);
      const anio = diaEnArgentina().slice(0, 4);
      const numeros = respuestas.map((r) => r.body.datos.numeroOrden as string).sort();
      expect(numeros).toEqual([1, 2, 3, 4].map((n) => `OC-${anio}-000${n}`));
    });
  });

  describe('Copias de la condición de pago y de la tasa de mora', () => {
    it('editar la condición o la tasa del proveedor no altera una orden guardada', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const { body } = await crear(orden([linea(variantes[0]!.id)])).expect(201);

      await con(request(contexto.app).put(`/api/condiciones-de-pago/${condicionId}`))
        .send({ nombre: '6 cuotas', cantidadCuotas: 6, diasPrimeraCuota: 15, diasEntreCuotas: 10, activo: false })
        .expect(200);
      const em = contexto.orm.em.fork();
      const proveedor = await em.findOneOrFail(Proveedor, proveedorId);
      proveedor.tasaInteresMoraAnual = 12;
      proveedor.plazoEntregaDias = 30;
      await em.flush();

      const { body: actual } = await obtener(body.datos.id).expect(200);
      expect(actual.datos).toMatchObject({
        cantidadCuotas: 3,
        diasPrimeraCuota: 30,
        diasEntreCuotas: 30,
        tasaInteresMoraAnual: 3.5,
        fechaEntregaEstimada: body.datos.fechaEntregaEstimada,
        // El nombre identifica la condición elegida; los valores que rigen son las copias
        condicionPago: '6 cuotas',
      });
    });
  });

  describe('GET /api/ordenes-compra', () => {
    it('lista con búsqueda por número, razón social o CUIT y filtros por estado, proveedor y fechas', async () => {
      const propio = await crearProducto({ codigo: 'CRI-077' });
      const ajeno = await crearProducto({ codigo: 'BAZ-001', proveedores: [otroProveedorId] });
      const primera = (await crear(orden([linea(propio.variantes[0]!.id)])).expect(201)).body.datos;
      const segunda = (
        await crear(orden([linea(ajeno.variantes[0]!.id)], { proveedorId: otroProveedorId })).expect(201)
      ).body.datos;
      await cancelar(primera.id).expect(200);

      const todas = await listar().expect(200);
      expect(todas.body).toMatchObject({ total: 2, pagina: 1 });
      // Lo más reciente primero
      expect(todas.body.datos.map((o: { id: number }) => o.id)).toEqual([segunda.id, primera.id]);
      expect(todas.body.datos[1]).toEqual({
        id: primera.id,
        numeroOrden: primera.numeroOrden,
        fechaEmision: primera.fechaEmision,
        fechaEntregaEstimada: primera.fechaEntregaEstimada,
        estado: 'CANCELADA',
        tipo: 'BIEN',
        proveedorId,
        proveedor: 'Cristalería Rigolleau S.A.',
        montoTotal: 21000,
      });

      const ids = async (query: Record<string, string | number>) =>
        (await listar(query).expect(200)).body.datos.map((o: { id: number }) => o.id);
      expect(await ids({ q: segunda.numeroOrden })).toEqual([segunda.id]);
      expect(await ids({ q: 'rigolleau' })).toEqual([primera.id]);
      expect(await ids({ q: '30-50001091-2' })).toEqual([segunda.id]);
      expect(await ids({ estado: 'ENVIADA' })).toEqual([segunda.id]);
      expect(await ids({ proveedorId })).toEqual([primera.id]);
      const hoy = diaEnArgentina();
      expect(await ids({ desde: hoy, hasta: hoy })).toHaveLength(2);
      expect(await ids({ desde: sumarDias(hoy, 1) })).toEqual([]);
      expect(await ids({ hasta: sumarDias(hoy, -1) })).toEqual([]);
    });

    it('rechaza un rango de fechas invertido', async () => {
      const { body } = await listar({ desde: '2026-12-10', hasta: '2026-12-01' }).expect(400);
      expect(body.campos).toEqual({ hasta: 'FORMATO_INVALIDO' });
    });

    it('responde 404 al obtener una orden inexistente', async () => {
      await obtener(999_999).expect(404);
    });
  });

  describe('POST /api/ordenes-compra/:id/cancelar', () => {
    it('cancela una orden enviada y no la cancela de nuevo', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const { body } = await crear(orden([linea(variantes[0]!.id)])).expect(201);
      const cancelada = await cancelar(body.datos.id).expect(200);
      expect(cancelada.body.datos).toMatchObject({ estado: 'CANCELADA' });
      expect(cancelada.body.datos.lineas[0].cantidadPendiente).toBe(0);
      const otra = await cancelar(body.datos.id).expect(409);
      expect(otra.body.code).toBe('ORDEN_COMPRA_NO_CANCELABLE');
    });

    it('no cancela una orden en otro estado', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const { body } = await crear(orden([linea(variantes[0]!.id)])).expect(201);
      for (const estado of [
        EstadoOrdenCompra.PARCIALMENTE_RECIBIDA,
        EstadoOrdenCompra.COMPLETADA,
        EstadoOrdenCompra.COMPLETADA_CON_FALTANTE,
      ]) {
        await simularRecepcion(body.datos.id, estado);
        const { body: error } = await cancelar(body.datos.id).expect(409);
        expect(error.code).toBe('ORDEN_COMPRA_NO_CANCELABLE');
      }
    });

    it('responde 404 con una orden inexistente', async () => {
      await cancelar(999_999).expect(404);
    });
  });

  describe('POST /api/ordenes-compra/:id/cerrar-con-faltante', () => {
    it('RNS-OC-07: cierra una orden parcialmente recibida con su motivo y su fecha', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const { body } = await crear(orden([linea(variantes[0]!.id, 10)])).expect(201);
      await simularRecepcion(body.datos.id, EstadoOrdenCompra.PARCIALMENTE_RECIBIDA, [6]);

      const { body: cerrada } = await cerrar(body.datos.id, { motivo: '  El proveedor discontinuó el color.  ' }).expect(
        200,
      );
      expect(cerrada.datos).toMatchObject({
        estado: 'COMPLETADA_CON_FALTANTE',
        motivoCierre: 'El proveedor discontinuó el color.',
        fechaCierre: expect.any(String),
      });
      expect(cerrada.datos.lineas[0]).toMatchObject({ cantidadRecibida: 6, cantidadPendiente: 0 });
      const otra = await cerrar(body.datos.id, { motivo: 'Otra vez.' }).expect(409);
      expect(otra.body.code).toBe('ORDEN_COMPRA_NO_CERRABLE');
    });

    it('RNS-OC-07: no cierra una orden en otro estado', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const { body } = await crear(orden([linea(variantes[0]!.id)])).expect(201);
      const enviada = await cerrar(body.datos.id, { motivo: 'Faltante.' }).expect(409);
      expect(enviada.body.code).toBe('ORDEN_COMPRA_NO_CERRABLE');
      for (const estado of [EstadoOrdenCompra.COMPLETADA, EstadoOrdenCompra.CANCELADA]) {
        await simularRecepcion(body.datos.id, estado);
        const { body: error } = await cerrar(body.datos.id, { motivo: 'Faltante.' }).expect(409);
        expect(error.code).toBe('ORDEN_COMPRA_NO_CERRABLE');
      }
    });

    it('exige un motivo de hasta 500 caracteres', async () => {
      const casos: [object, string][] = [
        [{}, 'REQUERIDO'],
        [{ motivo: '   ' }, 'DEMASIADO_CORTO'],
        [{ motivo: 'x'.repeat(501) }, 'DEMASIADO_LARGO'],
      ];
      for (const [cuerpo, codigo] of casos) {
        const { body } = await cerrar(1, cuerpo).expect(400);
        expect(body.campos).toEqual({ motivo: codigo });
      }
    });
  });

  describe('GET /api/ordenes-compra/variantes-elegibles', () => {
    it('ofrece las variantes activas de productos activos del proveedor, con su costo vigente', async () => {
      const copa = await crearProducto({ codigo: 'CRI-077', nombre: 'Copa de vino', costo: 2100 });
      const flete = await crearProducto({ codigo: 'FLE-001', nombre: 'Flete', tipo: 'SERVICIO', costo: 15000 });
      const inactivo = await crearProducto({ codigo: 'CRI-210', nombre: 'Vaso inactivo' });
      await activarProducto(inactivo.id, false);
      await crearProducto({ codigo: 'BAZ-001', nombre: 'Bandeja ajena', proveedores: [otroProveedorId] });

      const { body } = await elegibles({ proveedorId }).expect(200);
      expect(body.total).toBe(3);
      expect(body.datos.map((v: { codigoSku: string }) => v.codigoSku)).toEqual([
        copa.variantes[0]!.codigoSku,
        copa.variantes[1]!.codigoSku,
        flete.variantes[0]!.codigoSku,
      ]);
      expect(body.datos[0]).toEqual({
        varianteId: copa.variantes[0]!.id,
        codigoSku: copa.variantes[0]!.codigoSku,
        productoId: copa.id,
        producto: 'Copa de vino',
        tipo: 'BIEN',
        color: 'Ámbar',
        material: null,
        tamanio: null,
        costoVigente: 2100,
        disponible: 0,
        pendiente: 0,
        stockMinimo: 0,
      });

      const servicios = await elegibles({ proveedorId, tipo: 'SERVICIO' }).expect(200);
      // Un servicio no tiene stock
      expect(servicios.body.datos).toEqual([
        expect.objectContaining({
          varianteId: flete.variantes[0]!.id,
          costoVigente: 15000,
          disponible: null,
          pendiente: null,
          stockMinimo: null,
        }),
      ]);
      const busqueda = await elegibles({ proveedorId, q: '077-VER' }).expect(200);
      expect(busqueda.body.datos.map((v: { varianteId: number }) => v.varianteId)).toEqual([copa.variantes[1]!.id]);
      const ajenas = await elegibles({ proveedorId: otroProveedorId, tipo: 'SERVICIO' }).expect(200);
      expect(ajenas.body.total).toBe(0);
    });

    it('informa el stock disponible, lo pendiente de recibir y el mínimo de cada variante de bien', async () => {
      const copa = await crearProducto({ codigo: 'CRI-077', nombre: 'Copa de vino', stockMinimo: 12 });
      const [ambar, verde] = [copa.variantes[0]!.id, copa.variantes[1]!.id];
      await fijarStock(ambar, 4);
      await fijarStock(verde, 15);
      await crear(orden([linea(ambar, 6)])).expect(201);
      // Una orden cancelada no suma a lo pendiente
      const cancelada = (await crear(orden([linea(ambar, 20)])).expect(201)).body.datos.id;
      await cancelar(cancelada).expect(200);

      const { body } = await elegibles({ proveedorId }).expect(200);
      expect(body.datos).toEqual([
        expect.objectContaining({ varianteId: ambar, disponible: 4, pendiente: 6, stockMinimo: 12 }),
        expect.objectContaining({ varianteId: verde, disponible: 15, pendiente: 0, stockMinimo: 12 }),
      ]);
    });

    it('filtra las variantes de bienes cuyo disponible más lo pendiente no alcanza el stock mínimo', async () => {
      const copa = await crearProducto({ codigo: 'CRI-077', nombre: 'Copa de vino', stockMinimo: 12 });
      const vaso = await crearProducto({ codigo: 'CRI-081', nombre: 'Vaso', stockMinimo: 5 });
      await crearProducto({ codigo: 'FLE-001', nombre: 'Flete', tipo: 'SERVICIO' });
      const [copaAmbar, copaVerde] = [copa.variantes[0]!.id, copa.variantes[1]!.id];
      const [vasoAmbar, vasoVerde] = [vaso.variantes[0]!.id, vaso.variantes[1]!.id];
      await fijarStock(copaAmbar, 4); // 4 + 0 < 12: bajo el mínimo
      await fijarStock(copaVerde, 4); // 4 + 8 = 12: lo pendiente lo cubre
      await fijarStock(vasoAmbar, 5); // 5 = 5: alcanza el mínimo
      await fijarStock(vasoVerde, 0); // 0 + 3 < 5: bajo el mínimo aunque tenga pendiente
      await crear(orden([linea(copaVerde, 8), linea(vasoVerde, 3)])).expect(201);

      const { body } = await elegibles({ proveedorId, soloBajoMinimo: 'true' }).expect(200);
      expect(body.total).toBe(2);
      expect(body.datos.map((v: { varianteId: number }) => v.varianteId)).toEqual([copaAmbar, vasoVerde]);

      // Se combina con la búsqueda y la paginación
      const busqueda = await elegibles({ proveedorId, soloBajoMinimo: 'true', q: 'Vaso' }).expect(200);
      expect(busqueda.body.datos.map((v: { varianteId: number }) => v.varianteId)).toEqual([vasoVerde]);
      const pagina = await elegibles({ proveedorId, soloBajoMinimo: 'true', tamanio: 1, pagina: 2 }).expect(200);
      expect(pagina.body).toMatchObject({ total: 2, pagina: 2, tamanio: 1 });
      expect(pagina.body.datos.map((v: { varianteId: number }) => v.varianteId)).toEqual([vasoVerde]);

      // Sin el filtro se ofrecen todas; los servicios nunca están bajo el mínimo
      expect((await elegibles({ proveedorId }).expect(200)).body.total).toBe(5);
      const servicios = await elegibles({ proveedorId, soloBajoMinimo: 'true', tipo: 'SERVICIO' }).expect(200);
      expect(servicios.body).toMatchObject({ datos: [], total: 0 });
    });

    it('rechaza un valor no booleano en el filtro del stock mínimo', async () => {
      await elegibles({ proveedorId, soloBajoMinimo: 'quizas' }).expect(400);
    });

    it('exige el proveedor', async () => {
      const { body } = await elegibles({}).expect(400);
      expect(body.campos).toEqual({ proveedorId: 'REQUERIDO' });
    });
  });

  describe('Cantidad pendiente en el stock', () => {
    const pendienteEnStock = async (varianteId: number) => {
      const detalle = await con(request(contexto.app).get(`/api/stock/${varianteId}`)).expect(200);
      const listado = await con(request(contexto.app).get('/api/stock')).query({ tamanio: 100 }).expect(200);
      const fila = listado.body.datos.find((v: { varianteId: number }) => v.varianteId === varianteId);
      expect(fila.pendiente).toBe(detalle.body.datos.pendiente);
      return detalle.body.datos.pendiente as number;
    };

    it('RNS-MOV-07: suma lo solicitado y no recibido de las órdenes enviadas o parcialmente recibidas', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const [ambar, verde] = [variantes[0]!.id, variantes[1]!.id];
      const primera = (await crear(orden([linea(ambar, 10)])).expect(201)).body.datos.id;
      const segunda = (await crear(orden([linea(ambar, 5), linea(verde, 3)])).expect(201)).body.datos.id;
      expect(await pendienteEnStock(ambar)).toBe(15);
      expect(await pendienteEnStock(verde)).toBe(3);

      // Una orden cancelada no suma
      await cancelar(segunda).expect(200);
      expect(await pendienteEnStock(ambar)).toBe(10);
      expect(await pendienteEnStock(verde)).toBe(0);

      // Parcialmente recibida: suma lo que falta recibir
      await simularRecepcion(primera, EstadoOrdenCompra.PARCIALMENTE_RECIBIDA, [4]);
      expect(await pendienteEnStock(ambar)).toBe(6);
      const { body } = await obtener(primera).expect(200);
      expect(body.datos.lineas[0]).toMatchObject({ cantidadRecibida: 4, cantidadPendiente: 6 });

      // Cerrada con faltante: lo no recibido deja de contar
      await cerrar(primera, { motivo: 'El proveedor no tiene más unidades.' }).expect(200);
      expect(await pendienteEnStock(ambar)).toBe(0);
    });

    it('RNS-MOV-07: una orden completada no suma, ni lo recibido de más', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const ambar = variantes[0]!.id;
      const completada = (await crear(orden([linea(ambar, 10)])).expect(201)).body.datos.id;
      await simularRecepcion(completada, EstadoOrdenCompra.COMPLETADA, [10]);
      const excedida = (await crear(orden([linea(ambar, 4)])).expect(201)).body.datos.id;
      await simularRecepcion(excedida, EstadoOrdenCompra.PARCIALMENTE_RECIBIDA, [5]);
      expect(await pendienteEnStock(ambar)).toBe(0);
    });

    it('RNS-MOV-07: los servicios no suman al stock; su línea queda pendiente hasta facturarse', async () => {
      const { variantes } = await crearProducto({ codigo: 'FLE-001', tipo: 'SERVICIO' });
      const id = (await crear(orden([linea(variantes[0]!.id, 2)])).expect(201)).body.datos.id;
      await simularRecepcion(id, EstadoOrdenCompra.PARCIALMENTE_RECIBIDA);
      const pendientes = await contexto.enContexto(() => ordenesCompraService.cantidadesPendientes([variantes[0]!.id]));
      expect(pendientes.size).toBe(0);
      const { body } = await obtener(id).expect(200);
      expect(body.datos.lineas[0]).toMatchObject({ cantidadFacturada: 0, cantidadPendiente: 2 });
    });
  });

  describe('GET /api/ordenes-compra/:id/archivo', () => {
    beforeEach(async () => {
      await contexto.enContexto(() => datosFiscalesService.asegurarRegistro());
      await cambiarFiscales(contexto, { cuit: '30712345671', razonSocial: 'Bazar Champagne Florentina S.R.L.' });
    });

    /** Descarga el PDF de una orden como bytes. */
    const archivo = (id: number, sesion = cookie) =>
      request(contexto.app)
        .get(`${RUTA}/${id}/archivo`)
        .set('Cookie', sesion)
        .buffer(true)
        .parse((respuesta, listo) => {
          const partes: Buffer[] = [];
          respuesta.on('data', (parte: Buffer) => partes.push(parte));
          respuesta.on('end', () => listo(null, Buffer.concat(partes)));
        });

    it('devuelve el PDF de la orden para descargar, sin guardarlo', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077', nombre: 'Copa de vino' });
      const { body } = await crear(
        orden([linea(variantes[0]!.id, 10, 2100)], { observaciones: 'Entregar en el depósito de calle Mitre.' }),
      ).expect(201);
      const { id, numeroOrden } = body.datos as { id: number; numeroOrden: string };

      const respuesta = await archivo(id).expect(200);
      expect(respuesta.headers['content-type']).toContain('application/pdf');
      expect(respuesta.headers['cache-control']).toBe('no-store');
      expect(respuesta.headers['content-disposition']).toBe(
        `attachment; filename="${numeroOrden.toLowerCase()}.pdf"`,
      );
      const pdf = respuesta.body as Buffer;
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

      // Se genera en cada pedido: no queda ningún archivo guardado
      await archivo(id).expect(200);
      expect(await contexto.orm.em.fork().count(Archivo, { tipo: 'application/pdf' })).toBe(0);
    });

    it('informa el negocio, la orden, el proveedor, las condiciones copiadas, las líneas y el total', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077', nombre: 'Copa de vino' });
      const { body } = await crear(
        orden([linea(variantes[0]!.id, 10, 2100)], { observaciones: 'Entregar en el depósito de calle Mitre.' }),
      ).expect(201);

      const texto = textoDelPdf((await archivo(body.datos.id).expect(200)).body as Buffer);
      expect(texto).toContain('Bazar Champagne Florentina S.R.L.');
      expect(texto).toContain('CUIT 30-71234567-1');
      expect(texto).toContain('Orden de compra');
      expect(texto).toContain(body.datos.numeroOrden);
      expect(texto).toContain('Cristalería Rigolleau S.A.');
      expect(texto).toContain('Responsable inscripto');
      expect(texto).toContain('ventas@proveedor.test');
      expect(texto).toContain('3 cuotas a 30 días');
      expect(texto).toContain('A 30, 60 y 90 días de la factura');
      expect(texto).toContain('3,5 %');
      expect(texto).toContain(variantes[0]!.codigoSku);
      expect(texto).toContain('Copa de vino');
      expect(texto).toContain('21.000,00');
      expect(texto).toContain('Entregar en el depósito de calle Mitre.');
      expect(texto).toContain('Emitida por: prueba');
      expect(texto).toContain('Documento no válido como factura.');
      expect(texto).toContain('Página 1 de 1');
      expect(texto).not.toContain('Orden cancelada');
    });

    it('una orden cancelada lleva la leyenda «Orden cancelada»', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const id = (await crear(orden([linea(variantes[0]!.id)])).expect(201)).body.datos.id;
      await cancelar(id).expect(200);

      const texto = textoDelPdf((await archivo(id).expect(200)).body as Buffer);
      expect(texto).toContain('Orden cancelada');
    });

    it('RNS-OC-07: una orden cerrada con faltante lleva la leyenda y el motivo del cierre', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const id = (await crear(orden([linea(variantes[0]!.id, 10)])).expect(201)).body.datos.id;
      await simularRecepcion(id, EstadoOrdenCompra.PARCIALMENTE_RECIBIDA, [4]);
      await cerrar(id, { motivo: 'El proveedor discontinuó la copa.' }).expect(200);

      const texto = textoDelPdf((await archivo(id).expect(200)).body as Buffer);
      expect(texto).toContain('Cerrada con faltante');
      expect(texto).toContain('El proveedor discontinuó la copa.');
    });

    it('una orden con muchas líneas pasa a varias hojas, numeradas', async () => {
      const productos = [];
      for (let i = 0; i < 30; i++) productos.push(await crearProducto({ codigo: `CRI-${String(100 + i)}` }));
      const lineas = productos.flatMap((p) => p.variantes.map((v) => linea(v.id, 1, 100)));
      const id = (await crear(orden(lineas)).expect(201)).body.datos.id;

      const texto = textoDelPdf((await archivo(id).expect(200)).body as Buffer);
      const paginas = Number(/Página 1 de (\d+)/.exec(texto)?.[1]);
      expect(paginas).toBeGreaterThan(1);
      for (let pagina = 1; pagina <= paginas; pagina++) expect(texto).toContain(`Página ${pagina} de ${paginas}`);
      // La tabla repite su encabezado en la hoja siguiente
      expect(texto.split('Precio unitario').length - 1).toBeGreaterThan(1);
      expect(texto.split('Documento no válido como factura.').length - 1).toBe(paginas);
    });

    it('sin el CUIT o la razón social del negocio responde DATOS_FISCALES_INCOMPLETOS', async () => {
      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const id = (await crear(orden([linea(variantes[0]!.id)])).expect(201)).body.datos.id;
      await cambiarFiscales(contexto, { razonSocial: null });

      const { body } = await con(request(contexto.app).get(`${RUTA}/${id}/archivo`)).expect(409);
      expect(body.code).toBe('DATOS_FISCALES_INCOMPLETOS');
    });

    it('responde 404 con una orden inexistente y exige el permiso compras:gestionar', async () => {
      await con(request(contexto.app).get(`${RUTA}/999999/archivo`)).expect(404);

      const { variantes } = await crearProducto({ codigo: 'CRI-077' });
      const id = (await crear(orden([linea(variantes[0]!.id)])).expect(201)).body.datos.id;
      await crearUsuario(contexto.orm, { nombreUsuario: 'deposito', permisos: ['stock:leer'] });
      await request(contexto.app)
        .get(`${RUTA}/${id}/archivo`)
        .set('Cookie', await iniciarSesion(contexto.app, 'deposito'))
        .expect(403);
    });
  });

  describe('Uso de maestros', () => {
    it('una variante, su producto y el proveedor con órdenes quedan utilizados', async () => {
      const { id: productoId, variantes } = await crearProducto({ codigo: 'CRI-077' });
      await crear(orden([linea(variantes[0]!.id)])).expect(201);
      await contexto.enContexto(async () => {
        expect(await estaEnUso('variante', variantes[0]!.id)).toBe(true);
        expect(await estaEnUso('variante', variantes[1]!.id)).toBe(false);
        expect(await estaEnUso('producto', productoId)).toBe(true);
        expect(await estaEnUso('proveedor', proveedorId)).toBe(true);
      });
    });
  });
});
