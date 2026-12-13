import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { CanalVenta, NombreCanalVenta } from '../src/modules/canales-venta/canal-venta.entity';
import { canalesVentaService } from '../src/modules/canales-venta/canales-venta.service';
import { Categoria } from '../src/modules/categorias/categoria.entity';
import { CondicionPago } from '../src/modules/condiciones-pago/condicion-pago.entity';
import { MedioPago, NombreMedioPago } from '../src/modules/medios-pago/medio-pago.entity';
import { mediosPagoService } from '../src/modules/medios-pago/medios-pago.service';
import { cantidadSugerida } from '../src/modules/ordenes-compra/ordenes-compra.sugerencias';
import { ProductoVariante } from '../src/modules/productos/producto-variante.entity';
import { Producto } from '../src/modules/productos/producto.entity';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { StockDisponible } from '../src/modules/stock/stock-disponible.entity';
import { EstadoLineaVenta, LineaVenta } from '../src/modules/ventas/linea-venta.entity';
import { EstadoFacturacion, EstadoVenta, Venta } from '../src/modules/ventas/venta.entity';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const RUTA = '/api/ordenes-compra';
const DIA_MS = 24 * 60 * 60 * 1000;

interface Variante {
  id: number;
  codigoSku: string;
}

describe('Sugerencia de reposición (CUU5.1)', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];
  let categoriaId: number;
  /** Plazo de entrega de 5 días. */
  let proveedorId: number;
  /** Entrega inmediata (plazo 0). */
  let otroProveedorId: number;
  let condicionId: number;

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['compras:gestionar', 'productos:editar', 'precios:editar']);
    await contexto.enContexto(async () => {
      await canalesVentaService.asegurarCatalogo();
      await mediosPagoService.asegurarCatalogo();
    });
    const em = contexto.orm.em.fork();
    const categoria = em.create(Categoria, {
      nombre: 'Cristalería',
      descripcion: 'Copas y vasos.',
      padre: null,
    });
    const comunes = {
      email: 'ventas@proveedor.test',
      telefono: '011 4000-1234',
      metodosPago: 'TRANSFERENCIA',
      condicionTributaria: 'IVA',
      montoMinimoCompra: 0,
      tasaInteresMoraAnual: 0,
    };
    const proveedor = em.create(Proveedor, {
      ...comunes,
      razonSocial: 'Cristalería Rigolleau S.A.',
      cuit: '30712345671',
      plazoEntregaDias: 5,
    } as never);
    const otro = em.create(Proveedor, {
      ...comunes,
      razonSocial: 'Bazar Mayorista S.R.L.',
      cuit: '30500010912',
      plazoEntregaDias: 0,
    } as never);
    const condicion = em.create(CondicionPago, {
      nombre: 'Contado',
      cantidadCuotas: 1,
      diasPrimeraCuota: 0,
      diasEntreCuotas: 0,
    });
    await em.flush();
    categoriaId = categoria.id;
    proveedorId = proveedor.id;
    otroProveedorId = otro.id;
    condicionId = condicion.id;
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', cookie);
  const sugerencias = (query: Record<string, string | number>) =>
    con(request(contexto.app).get(`${RUTA}/sugerencias`)).query(query);
  const proveedores = () => con(request(contexto.app).get(`${RUTA}/sugerencias/proveedores`));

  /** Producto activo: un bien con dos variantes (Ámbar y Verde) o un servicio. */
  const crearProducto = async (opciones: {
    codigo: string;
    nombre?: string;
    tipo?: 'BIEN' | 'SERVICIO';
    proveedores?: number[];
    costo?: number;
    stockMinimo?: number;
  }) => {
    const comunes = {
      nombre: opciones.nombre ?? `Producto ${opciones.codigo}`,
      descripcion: 'Producto para la sugerencia de reposición.',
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
            stockMinimo: opciones.stockMinimo ?? 10,
            pesoUnitario: null,
            tamanioPorCapacidad: false,
            precio: 4500,
            variantes: [
              {
                color: 'Ámbar',
                material: null,
                tamanio: null,
                altoCm: null,
                anchoCm: null,
                largoCm: null,
              },
              {
                color: 'Verde',
                material: null,
                tamanio: null,
                altoCm: null,
                anchoCm: null,
                largoCm: null,
              },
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
    await em.nativeUpdate(Producto, { id }, { activo });
    await em.nativeUpdate(ProductoVariante, { producto: id }, { activo });
  };

  /** Fija el stock disponible de una variante sin registrar movimientos. */
  const fijarStock = async (varianteId: number, cantidad: number) => {
    const em = contexto.orm.em.fork();
    await em.nativeUpdate(StockDisponible, { variante: varianteId }, { cantidadDisponible: cantidad });
  };

  /** Emite una orden al proveedor: lo solicitado queda pendiente de recibir. */
  const pedir = (varianteId: number, cantidadSolicitada: number, proveedor = proveedorId) =>
    con(request(contexto.app).post(RUTA))
      .send({
        proveedorId: proveedor,
        condicionPagoId: condicionId,
        observaciones: null,
        lineas: [{ varianteId, cantidadSolicitada, precioUnitario: 2100 }],
      })
      .expect(201);

  /** Registra una venta de una línea directamente, con la fecha, el estado y el canal indicados. */
  const vender = async (
    varianteId: number,
    cantidad: number,
    opciones: {
      diasAtras?: number;
      estado?: EstadoVenta;
      canal?: NombreCanalVenta;
    } = {},
  ) => {
    const em = contexto.orm.em.fork();
    const estado = opciones.estado ?? EstadoVenta.COMPLETADA;
    const venta = em.create(Venta, {
      fechaVenta: new Date(Date.now() - (opciones.diasAtras ?? 1) * DIA_MS),
      totalBruto: 0,
      totalDescuentos: 0,
      totalImpuestos: 0,
      totalEnvio: 0,
      totalNeto: 0,
      estado,
      estadoFacturacion: EstadoFacturacion.SIN_FACTURAR,
      canal: await em.findOneOrFail(CanalVenta, {
        nombre: opciones.canal ?? NombreCanalVenta.MOSTRADOR,
      }),
      medioPago: await em.findOneOrFail(MedioPago, {
        nombre: NombreMedioPago.EFECTIVO,
      }),
    } as never);
    em.create(LineaVenta, {
      venta,
      variante: em.getReference(ProductoVariante, varianteId),
      cantidad,
      precioUnitarioVendido: 450000,
      descuentoAplicado: 0,
      subtotal: 450000 * cantidad,
      alicuotaIva: 21,
      estado: estado === EstadoVenta.CANCELADA ? EstadoLineaVenta.CANCELADA : EstadoLineaVenta.VIGENTE,
    } as never);
    await em.flush();
  };

  const ids = (datos: { varianteId: number }[]) => datos.map((d) => d.varianteId);

  describe('cantidadSugerida', () => {
    it('cubre 30 días de venta más el plazo de entrega y descuenta lo disponible y lo pendiente', () => {
      // 45 vendidas en 90 días, plazo 5: ⌈45 / 90 × 35⌉ = ⌈17,5⌉ = 18
      expect(cantidadSugerida({ stockMinimo: 10, disponible: 2, pendiente: 0 }, 45, 5)).toBe(26);
      // 90 vendidas, plazo 0: 30 días exactos
      expect(cantidadSugerida({ stockMinimo: 10, disponible: 2, pendiente: 3 }, 90, 0)).toBe(35);
    });

    it('sin ventas solo repone lo que falta para el stock mínimo, con un mínimo de 1', () => {
      expect(cantidadSugerida({ stockMinimo: 10, disponible: 2, pendiente: 3 }, 0, 5)).toBe(5);
      expect(cantidadSugerida({ stockMinimo: 10, disponible: 12, pendiente: 0 }, 0, 5)).toBe(1);
    });
  });

  describe('GET /api/ordenes-compra/sugerencias', () => {
    it('incluye las variantes de bienes bajo el stock mínimo y excluye servicios, inactivos y las cubiertas', async () => {
      const copa = await crearProducto({
        codigo: 'CRI-077',
        nombre: 'Copa de vino',
        stockMinimo: 10,
      });
      const vaso = await crearProducto({
        codigo: 'CRI-081',
        nombre: 'Vaso',
        stockMinimo: 10,
      });
      const inactivo = await crearProducto({
        codigo: 'CRI-210',
        nombre: 'Jarra inactiva',
        stockMinimo: 10,
      });
      await activarProducto(inactivo.id, false);
      await crearProducto({
        codigo: 'FLE-001',
        nombre: 'Flete',
        tipo: 'SERVICIO',
      });
      await crearProducto({
        codigo: 'BAZ-001',
        nombre: 'Bandeja ajena',
        proveedores: [otroProveedorId],
      });

      const [copaAmbar, copaVerde] = [copa.variantes[0]!.id, copa.variantes[1]!.id];
      const [vasoAmbar, vasoVerde] = [vaso.variantes[0]!.id, vaso.variantes[1]!.id];
      await fijarStock(copaAmbar, 2); // 2 < 10: entra
      await fijarStock(copaVerde, 10); // sobre el mínimo: no entra
      await fijarStock(vasoAmbar, 4); // 4 + 6 pendientes = 10: lo pendiente cubre el faltante
      await fijarStock(vasoVerde, 1); // 1 + 3 pendientes < 10: entra aunque tenga pendiente
      await pedir(vasoAmbar, 6);
      await pedir(vasoVerde, 3);

      const { body } = await sugerencias({ proveedorId }).expect(200);
      expect(ids(body.datos)).toEqual([copaAmbar, vasoVerde]);
      expect(body.datos[0]).toEqual({
        varianteId: copaAmbar,
        codigoSku: copa.variantes[0]!.codigoSku,
        productoId: copa.id,
        producto: 'Copa de vino',
        color: 'Ámbar',
        material: null,
        tamanio: null,
        disponible: 2,
        pendiente: 0,
        stockMinimo: 10,
        vendidas: 0,
        cantidadSugerida: 8,
        costoVigente: 2100,
        bajaConfianza: true,
      });
      expect(body.datos[1]).toMatchObject({
        disponible: 1,
        pendiente: 3,
        cantidadSugerida: 6,
      });
    });

    it('con ventas en los últimos 90 días calcula la demanda diaria; sin ventas, es de baja confianza', async () => {
      const copa = await crearProducto({ codigo: 'CRI-077', stockMinimo: 10 });
      const [ambar, verde] = [copa.variantes[0]!.id, copa.variantes[1]!.id];
      await fijarStock(ambar, 2);
      await fijarStock(verde, 2);
      // 45 unidades en 90 días, de dos canales
      await vender(ambar, 30, { diasAtras: 10 });
      await vender(ambar, 15, {
        diasAtras: 80,
        canal: NombreCanalVenta.REDES_SOCIALES,
      });
      // Fuera del período: no cuenta
      await vender(verde, 50, { diasAtras: 100 });

      const { body } = await sugerencias({ proveedorId }).expect(200);
      // Plazo 5: ⌈45 / 90 × 35⌉ = 18; 10 + 18 − 2 = 26
      expect(body.datos[0]).toMatchObject({
        varianteId: ambar,
        vendidas: 45,
        cantidadSugerida: 26,
        bajaConfianza: false,
      });
      expect(body.datos[1]).toMatchObject({
        varianteId: verde,
        vendidas: 0,
        cantidadSugerida: 8,
        bajaConfianza: true,
      });
    });

    it('las ventas canceladas no cuentan en la demanda', async () => {
      const copa = await crearProducto({ codigo: 'CRI-077', stockMinimo: 10 });
      const ambar = copa.variantes[0]!.id;
      await fijarStock(ambar, 2);
      await vender(ambar, 9, { diasAtras: 5 });
      await vender(ambar, 90, { diasAtras: 5, estado: EstadoVenta.CANCELADA });

      const { body } = await sugerencias({ proveedorId }).expect(200);
      // ⌈9 / 90 × 35⌉ = ⌈3,5⌉ = 4; 10 + 4 − 2 = 12
      expect(body.datos[0]).toMatchObject({
        varianteId: ambar,
        vendidas: 9,
        cantidadSugerida: 12,
      });
    });

    it('una variante con varios proveedores aparece en cada uno, con la cantidad según su plazo de entrega', async () => {
      const copa = await crearProducto({
        codigo: 'CRI-077',
        stockMinimo: 10,
        proveedores: [proveedorId, otroProveedorId],
      });
      const ambar = copa.variantes[0]!.id;
      await fijarStock(ambar, 2);
      await fijarStock(copa.variantes[1]!.id, 10);
      await vender(ambar, 90, { diasAtras: 3 });

      const conPlazo = await sugerencias({ proveedorId }).expect(200);
      const inmediato = await sugerencias({
        proveedorId: otroProveedorId,
      }).expect(200);
      // Plazo 5: 10 + 35 − 2 = 43. Plazo 0: 10 + 30 − 2 = 38
      expect(conPlazo.body.datos).toEqual([expect.objectContaining({ varianteId: ambar, cantidadSugerida: 43 })]);
      expect(inmediato.body.datos).toEqual([expect.objectContaining({ varianteId: ambar, cantidadSugerida: 38 })]);
    });

    it('RNS-OC-09: un proveedor inactivo no tiene sugerencias', async () => {
      const copa = await crearProducto({ codigo: 'CRI-077', stockMinimo: 10 });
      await fijarStock(copa.variantes[0]!.id, 2);
      await contexto.orm.em.fork().nativeUpdate(Proveedor, { id: proveedorId }, { activo: false });

      const { body } = await sugerencias({ proveedorId }).expect(200);
      expect(body.datos).toEqual([]);
    });

    it('exige el proveedor, responde 404 si no existe y exige el permiso compras:gestionar', async () => {
      const { body } = await sugerencias({}).expect(400);
      expect(body.campos).toEqual({ proveedorId: 'REQUERIDO' });
      await sugerencias({ proveedorId: 999999 }).expect(404);

      await crearUsuario(contexto.orm, {
        nombreUsuario: 'vendedor',
        permisos: ['productos:leer'],
      });
      const sinPermiso = await iniciarSesion(contexto.app, 'vendedor');
      await request(contexto.app)
        .get(`${RUTA}/sugerencias`)
        .query({ proveedorId })
        .set('Cookie', sinPermiso)
        .expect(403);
      await request(contexto.app).get(`${RUTA}/sugerencias/proveedores`).set('Cookie', sinPermiso).expect(403);
    });
  });

  describe('GET /api/ordenes-compra/sugerencias/proveedores', () => {
    it('lista los proveedores activos con sugerencias y cuántas variantes sugiere cada uno', async () => {
      const copa = await crearProducto({
        codigo: 'CRI-077',
        stockMinimo: 10,
        proveedores: [proveedorId, otroProveedorId],
      });
      const vaso = await crearProducto({ codigo: 'CRI-081', stockMinimo: 10 });
      await fijarStock(copa.variantes[0]!.id, 2);
      await fijarStock(copa.variantes[1]!.id, 10);
      await fijarStock(vaso.variantes[0]!.id, 0);
      await fijarStock(vaso.variantes[1]!.id, 0);

      const { body } = await proveedores().expect(200);
      expect(body.datos).toEqual([
        {
          proveedorId: otroProveedorId,
          razonSocial: 'Bazar Mayorista S.R.L.',
          cuit: '30500010912',
          plazoEntregaDias: 0,
          variantes: 1,
        },
        {
          proveedorId,
          razonSocial: 'Cristalería Rigolleau S.A.',
          cuit: '30712345671',
          plazoEntregaDias: 5,
          variantes: 3,
        },
      ]);
    });

    it('omite a los proveedores inactivos y a los que no tienen variantes bajo el mínimo', async () => {
      const copa = await crearProducto({
        codigo: 'CRI-077',
        stockMinimo: 10,
        proveedores: [proveedorId, otroProveedorId],
      });
      await fijarStock(copa.variantes[0]!.id, 2);
      await fijarStock(copa.variantes[1]!.id, 10);
      await crearProducto({
        codigo: 'BAZ-001',
        stockMinimo: 0,
        proveedores: [otroProveedorId],
      });
      await contexto.orm.em.fork().nativeUpdate(Proveedor, { id: proveedorId }, { activo: false });

      const { body } = await proveedores().expect(200);
      expect(body.datos).toEqual([expect.objectContaining({ proveedorId: otroProveedorId, variantes: 1 })]);

      await contexto.orm.em.fork().nativeUpdate(Proveedor, { id: otroProveedorId }, { activo: false });
      expect((await proveedores().expect(200)).body.datos).toEqual([]);
    });
  });
});
