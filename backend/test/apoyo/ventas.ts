import request from 'supertest';
import { CanalVenta, NombreCanalVenta } from '../../src/modules/canales-venta/canal-venta.entity';
import { canalesVentaService } from '../../src/modules/canales-venta/canales-venta.service';
import { Categoria } from '../../src/modules/categorias/categoria.entity';
import { DatosFiscales } from '../../src/modules/datos-fiscales/datos-fiscales.entity';
import { datosFiscalesService } from '../../src/modules/datos-fiscales/datos-fiscales.service';
import { mediosPagoService } from '../../src/modules/medios-pago/medios-pago.service';
import { ProductoVariante } from '../../src/modules/productos/producto-variante.entity';
import { Producto } from '../../src/modules/productos/producto.entity';
import { Proveedor } from '../../src/modules/proveedores/proveedor.entity';
import { StockDisponible } from '../../src/modules/stock/stock-disponible.entity';
import type { Permiso } from '../../src/shared/auth/permisos';
import type { ContextoDePrueba } from './contexto';
import { crearUsuario, iniciarSesion } from './datos';

/**
 * Permisos del usuario `prueba` del escenario: registra, consulta y cancela ventas, administra a los mayoristas, prepara
 * productos y stock, gestiona los pedidos y las
 * devoluciones y consulta el stock sin rotación.
 */
const PERMISOS: Permiso[] = [
  'ventas:registrar',
  'ventas:leer',
  'ventas:cancelar',
  'ventas:editar',
  'mayoristas:administrar',
  'stock:ajustar',
  'productos:editar',
  'precios:editar',
  'pedidos:gestionar',
  'stock:leer',
  'analisis:leer',
  'devoluciones:registrar',
  'devoluciones:verificar',
  'devoluciones:evaluar',
];

export interface EscenarioDeVentas {
  cookie: string[];
  vendedorId: number;
  productoId: number;
  /** Dos variantes activas del mismo producto ($4.500): la primera con 10 unidades y la segunda con 3. */
  variantes: number[];
  /** Venta de mostrador en efectivo de dos unidades de la primera variante ($9.000), con los cambios indicados. */
  registrar(cambios?: Record<string, unknown>): request.Test;
  obtener(ventaId: number): request.Test;
  ajustar(varianteId: number, cantidad: number): Promise<unknown>;
  disponible(varianteId: number): Promise<number>;
}

/** Modifica los datos fiscales del negocio. Los importes, en centavos. */
export async function cambiarFiscales(contexto: ContextoDePrueba, cambios: Partial<DatosFiscales>): Promise<void> {
  const fork = contexto.orm.em.fork();
  Object.assign(await fork.findOneOrFail(DatosFiscales, { id: { $gt: 0 } }), cambios);
  await fork.flush();
}

/** Datos del negocio que figuran en las facturas y sus notas. */
export const DATOS_DE_FACTURA = {
  domicilioComercial: 'San Martín 1250, Paraná, Entre Ríos',
  ingresosBrutos: '901-123456-7',
  inicioActividades: '1996-03-01',
};

/** Datos de entrega de una venta con envío (CUU12.1). */
export const ENTREGA = {
  nombreDestinatario: 'Lucía Fernández',
  telefonoContacto: '341 555-0142',
  direccion: {
    calle: 'San Martín',
    numero: '1450',
    piso: '3',
    departamento: 'B',
    codigoPostal: '2000',
    localidad: 'Rosario',
    provincia: 'SANTA_FE',
  },
} as const;

export async function cambiarCanal(
  contexto: ContextoDePrueba,
  nombre: NombreCanalVenta,
  cambios: Partial<CanalVenta>,
): Promise<void> {
  const fork = contexto.orm.em.fork();
  Object.assign(await fork.findOneOrFail(CanalVenta, { nombre }), cambios);
  await fork.flush();
}

/**
 * Deja lista la base para registrar ventas: catálogos fijos, datos fiscales completos, un usuario con sesión y un
 * producto activo con precio y stock. Se llama en el `beforeEach` de cada archivo de tests de ventas.
 */
export async function prepararEscenarioDeVentas(contexto: ContextoDePrueba): Promise<EscenarioDeVentas> {
  await contexto.enContexto(async () => {
    await canalesVentaService.asegurarCatalogo();
    await mediosPagoService.asegurarCatalogo();
    await datosFiscalesService.asegurarRegistro();
  });
  await cambiarFiscales(contexto, { cuit: '30712345671', razonSocial: 'Bazar Champagne Florentina S.R.L.' });

  const usuario = await crearUsuario(contexto.orm, { permisos: PERMISOS });
  const cookie = await iniciarSesion(contexto.app);
  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', cookie);

  const fork = contexto.orm.em.fork();
  const categoria = fork.create(Categoria, { nombre: 'Cristalería', descripcion: 'Copas y vasos.', padre: null });
  const proveedor = fork.create(Proveedor, {
    razonSocial: 'Cristalería Rigolleau S.A.',
    cuit: '30712345671',
    email: 'ventas@rigolleau.test',
    telefono: '011 4000-1234',
    plazoEntregaDias: 5,
    metodosPago: 'TRANSFERENCIA',
    condicionTributaria: 'IVA',
    montoMinimoCompra: 0,
  } as never);
  await fork.flush();

  const { body } = await con(request(contexto.app).post('/api/productos'))
    .send({
      nombre: 'Copa de vino Rigolleau',
      descripcion: 'Copa de vidrio para vino.',
      stockMinimo: 0,
      codigoInterno: 'CRI-077',
      pesoUnitario: null,
      tamanioPorCapacidad: true,
      categoriaId: categoria.id,
      proveedorIds: [proveedor.id],
      precio: 4500,
      costo: 2100,
      tipo: 'BIEN',
      usaToleranciaBase: true,
      toleranciaPrecioPorcentaje: null,
      toleranciaCantidadPorcentaje: null,
      variantes: [
        { color: 'Ámbar', material: null, tamanio: '350 ml', altoCm: null, anchoCm: null, largoCm: null },
        { color: 'Transparente', material: null, tamanio: '350 ml', altoCm: null, anchoCm: null, largoCm: null },
      ],
    })
    .expect(201);
  const productoId: number = body.datos.id;
  const variantes: number[] = body.datos.variantes.map((v: { id: number }) => v.id);
  // La activación exige una foto (RNS-STK-03): acá se activa directo, porque no es lo que se prueba
  await fork.nativeUpdate(Producto, { id: productoId }, { activo: true });
  await fork.nativeUpdate(ProductoVariante, { producto: productoId }, { activo: true });

  const ajustar = (varianteId: number, cantidad: number) =>
    con(request(contexto.app).post(`/api/stock/${varianteId}/ajustar`))
      .send({ modo: 'DIFERENCIA', tipo: 'AJUSTE_INVENTARIO', cantidad, motivo: 'Conteo del depósito.' })
      .expect(200);
  await ajustar(variantes[0]!, 10);
  await ajustar(variantes[1]!, 3);

  return {
    cookie,
    vendedorId: usuario.id,
    productoId,
    variantes,
    registrar: (cambios = {}) =>
      con(request(contexto.app).post('/api/ventas')).send({
        canal: 'MOSTRADOR',
        medioPago: 'EFECTIVO',
        lineas: [{ varianteId: variantes[0], cantidad: 2 }],
        ...cambios,
      }),
    obtener: (ventaId) => con(request(contexto.app).get(`/api/ventas/${ventaId}`)),
    ajustar,
    disponible: async (varianteId) =>
      (await contexto.orm.em.fork().findOneOrFail(StockDisponible, { variante: varianteId })).cantidadDisponible,
  };
}
