import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AplicableA, Descuento, TipoDescuento } from '../src/modules/descuentos/descuento.entity';
import { ProductoVariante } from '../src/modules/productos/producto-variante.entity';
import { Producto } from '../src/modules/productos/producto.entity';
import { Venta } from '../src/modules/ventas/venta.entity';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

const RUTA = '/api/sin-rotacion';
const DIA = 24 * 60 * 60 * 1000;
const haceDias = (dias: number) => new Date(Date.now() - dias * DIA);

describe('Sin rotación', () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;

  beforeEach(async () => {
    e = await prepararEscenarioDeVentas(contexto);
    // Las dos variantes (10 y 3 unidades, costo $2.100) se dieron de alta hace 40 días
    await contexto.orm.em
      .fork()
      .nativeUpdate(ProductoVariante, { producto: e.productoId }, { fechaCreacion: haceDias(40) });
  });

  const listar = (consulta: Record<string, string | number> = {}) =>
    request(contexto.app).get(RUTA).query(consulta).set('Cookie', e.cookie);
  const skus = (body: { datos: { varianteId: number }[] }) => body.datos.map((fila) => fila.varianteId);
  const fechaDeVenta = (ventaId: number, fecha: Date) =>
    contexto.orm.em.fork().nativeUpdate(Venta, { id: ventaId }, { fechaVenta: fecha });

  it('CUU8.1: lista las variantes sin ventas en el período con su valor inmovilizado', async () => {
    const { body } = await listar({ periodo: 30 }).expect(200);
    expect(body.total).toBe(2);
    expect(body.productos).toBe(1);
    expect(body.valorInmovilizado).toBe(27300);
    expect(body.datos[0]).toMatchObject({
      producto: 'Copa de vino Rigolleau',
      disponible: 10,
      ultimaVenta: null,
      diasSinVenta: 40,
      costoVigente: 2100,
      valorInmovilizado: 21000,
    });
    // Con 60 días, el alta todavía es reciente
    const { body: sesenta } = await listar({ periodo: 60 }).expect(200);
    expect(sesenta).toMatchObject({ total: 0, valorInmovilizado: 0, productos: 0 });
  });

  it('una venta dentro del período saca a la variante del listado', async () => {
    await e.registrar().expect(201);
    const { body } = await listar().expect(200);
    expect(skus(body)).toEqual([e.variantes[1]]);
    expect(body.valorInmovilizado).toBe(6300);
  });

  it('cuenta los días desde la última venta cuando es anterior al período', async () => {
    const { body: venta } = await e.registrar().expect(201);
    await fechaDeVenta(venta.datos.id, haceDias(35));

    const { body } = await listar({ periodo: 30, orden: 'valorInmovilizado' }).expect(200);
    const fila = body.datos.find((f: { varianteId: number }) => f.varianteId === e.variantes[0]);
    expect(fila).toMatchObject({ disponible: 8, diasSinVenta: 35, valorInmovilizado: 16800 });
    expect(fila.ultimaVenta).not.toBeNull();
  });

  it('una venta cancelada no cuenta como venta', async () => {
    const { body: venta } = await e.registrar().expect(201);
    await request(contexto.app).post(`/api/ventas/${venta.datos.id}/cancelar`).set('Cookie', e.cookie).expect(200);

    const { body } = await listar().expect(200);
    expect(skus(body).sort()).toEqual([...e.variantes].sort());
  });

  it('excluye las variantes sin stock y los productos inactivos', async () => {
    await e.ajustar(e.variantes[1]!, -3);
    const { body } = await listar().expect(200);
    expect(skus(body)).toEqual([e.variantes[0]]);

    await contexto.orm.em.fork().nativeUpdate(Producto, { id: e.productoId }, { activo: false });
    const { body: inactivo } = await listar().expect(200);
    expect(inactivo.total).toBe(0);
  });

  it('ordena por valor inmovilizado y busca por SKU', async () => {
    const { body } = await listar({ orden: 'valorInmovilizado', direccion: 'asc' }).expect(200);
    expect(skus(body)).toEqual([e.variantes[1], e.variantes[0]]);

    const { body: buscado } = await listar({ q: 'TRA' }).expect(200);
    expect(skus(buscado)).toEqual([e.variantes[1]]);
  });

  it('informa la promoción que ya rige para cada variante', async () => {
    const em = contexto.orm.em.fork();
    em.create(Descuento, {
      nombre: 'Liquidación de copas',
      tipoDescuento: TipoDescuento.PORCENTAJE,
      valor: 25,
      aplicableA: AplicableA.PRODUCTO_VARIANTE,
      variante: e.variantes[0]!,
      fechaInicio: diaEnArgentina(),
      fechaFin: sumarDias(diaEnArgentina(), 10),
      cantidadMinimaCompra: 1,
      fechaCancelacion: null,
    });
    await em.flush();
    const { body } = await listar().expect(200);
    const porVariante = new Map(body.datos.map((fila: { varianteId: number }) => [fila.varianteId, fila]));
    expect(porVariante.get(e.variantes[0])).toMatchObject({
      descuentoVigente: { nombre: 'Liquidación de copas', porcentaje: 25 },
    });
    expect(porVariante.get(e.variantes[1])).toMatchObject({ descuentoVigente: null });
  });

  it('rechaza un período distinto de 30, 60 o 90 días', async () => {
    const { body } = await listar({ periodo: 45 }).expect(400);
    expect(body.campos).toHaveProperty('periodo');
  });

  it('exige el permiso de análisis', async () => {
    await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar'] });
    const cookie = await iniciarSesion(contexto.app, 'vendedora');
    await request(contexto.app).get(RUTA).set('Cookie', cookie).expect(403);
  });
});
