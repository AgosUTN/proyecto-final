import request from 'supertest';
import { Categoria } from '../../src/modules/categorias/categoria.entity';
import { CondicionPago } from '../../src/modules/condiciones-pago/condicion-pago.entity';
import { Producto } from '../../src/modules/productos/producto.entity';
import { Proveedor } from '../../src/modules/proveedores/proveedor.entity';
import { ToleranciaCompra } from '../../src/modules/tolerancias-compra/tolerancia-compra.entity';
import type { Permiso } from '../../src/shared/auth/permisos';
import { diaEnArgentina } from '../../src/shared/fecha';
import type { ContextoDePrueba } from './contexto';
import { crearUsuario, iniciarSesion } from './datos';

export interface VarianteDePrueba {
  id: number;
  codigoSku: string;
}

export interface LineaDeOrden {
  id: number;
  varianteId: number;
}

export interface OrdenDePrueba {
  id: number;
  numeroOrden: string;
  lineas: LineaDeOrden[];
}

export interface OpcionesDeOrden {
  proveedorId?: number;
  condicionPagoId?: number;
  precioUnitario?: number;
}

export interface CambiosDeLinea {
  remito?: number;
  recibida?: number;
  estado?: 'CONFORME' | 'DANADO' | 'INCORRECTO';
  observacion?: string | null;
}

/**
 * Circuito de compra para los tests de recepciones: un proveedor con sus productos, una condición de pago, las
 * tolerancias generales en 0 y una sesión que carga productos y órdenes. Las recepciones se registran con otras
 * sesiones, para controlar sus permisos.
 */
export async function prepararCompras(contexto: ContextoDePrueba) {
  const { orm, app } = contexto;

  /** Sesión de un usuario nuevo con esos permisos. */
  const sesion = async (nombreUsuario: string, permisos: Permiso[]) => {
    await crearUsuario(orm, { nombreUsuario, permisos });
    return iniciarSesion(app, nombreUsuario);
  };
  const compras = await sesion('compras', [
    'compras:gestionar',
    'productos:leer',
    'productos:editar',
    'precios:editar',
    'stock:leer',
  ]);

  const em = orm.em.fork();
  const categoria = em.create(Categoria, { nombre: 'Cristalería', descripcion: 'Copas y vasos.', padre: null });
  const proveedor = (razonSocial: string, cuit: string) =>
    em.create(Proveedor, {
      razonSocial,
      cuit,
      email: 'ventas@proveedor.test',
      telefono: '011 4000-1234',
      metodosPago: 'TRANSFERENCIA',
      condicionTributaria: 'IVA',
      plazoEntregaDias: 5,
      montoMinimoCompra: 0,
      tasaInteresMoraAnual: 0,
    } as never);
  const propio = proveedor('Cristalería Rigolleau S.A.', '30712345671');
  const ajeno = proveedor('Bazar Mayorista S.R.L.', '30500010912');
  const condicion = em.create(CondicionPago, {
    nombre: 'Contado',
    cantidadCuotas: 1,
    diasPrimeraCuota: 0,
    diasEntreCuotas: 0,
  });
  em.create(ToleranciaCompra, {
    toleranciaPrecioPorcentaje: 0,
    toleranciaCantidadPorcentaje: 0,
    toleranciaTotalPorcentaje: 0,
  });
  await em.flush();
  const proveedorId = propio.id;
  const otroProveedorId = ajeno.id;

  /** Producto activo: un bien con dos variantes o un servicio. */
  const crearProducto = async (
    codigo: string,
    opciones: { proveedorId?: number; tipo?: 'BIEN' | 'SERVICIO' } = {},
  ): Promise<VarianteDePrueba[]> => {
    const medidas = { material: null, tamanio: null, altoCm: null, anchoCm: null, largoCm: null };
    const comunes = {
      nombre: `Producto ${codigo}`,
      descripcion: 'Producto para las recepciones.',
      codigoInterno: codigo,
      categoriaId: categoria.id,
      proveedorIds: [opciones.proveedorId ?? proveedorId],
      costo: 100,
      usaToleranciaBase: true,
      toleranciaPrecioPorcentaje: null,
      toleranciaCantidadPorcentaje: null,
    };
    const { body } = await request(app)
      .post('/api/productos')
      .set('Cookie', compras)
      .send(
        opciones.tipo === 'SERVICIO'
          ? { ...comunes, tipo: 'SERVICIO' }
          : {
              ...comunes,
              tipo: 'BIEN',
              stockMinimo: 0,
              pesoUnitario: null,
              tamanioPorCapacidad: false,
              precio: 200,
              variantes: [
                { color: 'Ámbar', ...medidas },
                { color: 'Verde', ...medidas },
              ],
            },
      )
      .expect(201);
    // Se activa sin pasar por las fotos (RNS-STK-03)
    const propias = orm.em.fork();
    const producto = await propias.findOneOrFail(Producto, body.datos.id as number, { populate: ['variantes'] });
    producto.activo = true;
    for (const variante of producto.variantes) variante.activo = true;
    await propias.flush();
    return body.datos.variantes as VarianteDePrueba[];
  };

  const crearOrden = async (
    lineas: [variante: VarianteDePrueba, cantidad: number][],
    proveedorDeLaOrden = proveedorId,
    opciones: OpcionesDeOrden = {},
  ): Promise<OrdenDePrueba> => {
    const { body } = await request(app)
      .post('/api/ordenes-compra')
      .set('Cookie', compras)
      .send({
        proveedorId: proveedorDeLaOrden,
        condicionPagoId: opciones.condicionPagoId ?? condicion.id,
        observaciones: null,
        lineas: lineas.map(([variante, cantidadSolicitada]) => ({
          varianteId: variante.id,
          cantidadSolicitada,
          precioUnitario: opciones.precioUnitario ?? 100,
        })),
      })
      .expect(201);
    return body.datos as OrdenDePrueba;
  };

  /** Detalle de la orden, como lo consulta compras. */
  const obtenerOrden = async (id: number) =>
    (await request(app).get(`/api/ordenes-compra/${id}`).set('Cookie', compras).expect(200)).body.datos;

  /** Stock disponible y pendiente de recibir de una variante. */
  const stockDe = async (varianteId: number): Promise<{ disponible: number; pendiente: number }> => {
    const { body } = await request(app).get(`/api/stock/${varianteId}`).set('Cookie', compras).expect(200);
    return { disponible: body.datos.disponible, pendiente: body.datos.pendiente };
  };

  /** Tolerancias generales, en porcentaje; las que no se indican no cambian. */
  const fijarTolerancias = async (valores: { cantidad?: number; precio?: number; total?: number }) => {
    const propias = orm.em.fork();
    const tolerancias = await propias.findOneOrFail(ToleranciaCompra, { id: { $gt: 0 } });
    if (valores.cantidad !== undefined) tolerancias.toleranciaCantidadPorcentaje = valores.cantidad;
    if (valores.precio !== undefined) tolerancias.toleranciaPrecioPorcentaje = valores.precio;
    if (valores.total !== undefined) tolerancias.toleranciaTotalPorcentaje = valores.total;
    await propias.flush();
  };
  const fijarTolerancia = (cantidad: number) => fijarTolerancias({ cantidad });

  /** Otra condición de pago activa. Devuelve su id. */
  const crearCondicion = async (
    nombre: string,
    plan: { cantidadCuotas: number; diasPrimeraCuota: number; diasEntreCuotas: number },
  ): Promise<number> => {
    const propias = orm.em.fork();
    const nueva = propias.create(CondicionPago, { nombre, ...plan });
    await propias.flush();
    return nueva.id;
  };

  /** Cambia datos del proveedor propio sin pasar por la API. */
  const cambiarProveedor = async (cambios: Partial<Proveedor>) => {
    const propias = orm.em.fork();
    Object.assign(await propias.findOneOrFail(Proveedor, proveedorId), cambios);
    await propias.flush();
  };

  return {
    compras,
    sesion,
    proveedorId,
    otroProveedorId,
    crearProducto,
    crearOrden,
    obtenerOrden,
    stockDe,
    fijarTolerancia,
    fijarTolerancias,
    condicionPagoId: condicion.id,
    crearCondicion,
    cambiarProveedor,
  };
}

export type Compras = Awaited<ReturnType<typeof prepararCompras>>;

/** Línea de recepción de una línea de orden; por defecto, 10 unidades conformes. */
export function lineaDeOrden(linea: LineaDeOrden, cambios: CambiosDeLinea = {}) {
  return lineaDeVariante(linea.varianteId, cambios, linea.id);
}

/** Línea de recepción de una variante sin línea de orden. */
export function lineaDeVariante(varianteId: number, cambios: CambiosDeLinea = {}, lineaOrdenId: number | null = null) {
  const estado = cambios.estado ?? 'CONFORME';
  const remito = cambios.remito ?? 10;
  return {
    lineaOrdenId,
    varianteId,
    cantidadRemito: remito,
    cantidadRecibida: cambios.recibida ?? remito,
    estadoProducto: estado,
    observacion: cambios.observacion === undefined ? (estado === 'CONFORME' ? null : 'Pico astillado') : cambios.observacion,
  };
}

/** Cuerpo del alta de una recepción. */
export function recepcion(proveedorId: number, ordenes: OrdenDePrueba[], lineas: object[], cambios: object = {}) {
  return {
    proveedorId,
    numeroRemito: '0001-00004521',
    fechaRecepcion: diaEnArgentina(),
    observaciones: null,
    ordenIds: ordenes.map((orden) => orden.id),
    lineas,
    motivoAprobacion: null,
    ...cambios,
  };
}
