import { IsolationLevel, LockMode, UniqueConstraintViolationException, type FilterQuery } from '@mikro-orm/mysql';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import type { Permiso } from '../../shared/auth/permisos';
import { em } from '../../shared/db/orm';
import { diaEnArgentina } from '../../shared/fecha';
import { ApiError, ERRORES_GENERALES, type ExcesoTolerancia } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { escaparLike, paginar, paginarLista, type Pagina } from '../../shared/http/paginacion';
import { archivosService } from '../archivos/archivos.service';
import { extensionDeDocumento, tipoDeDocumento, type DocumentoAdjunto } from '../archivos/documentos';
import type { ComprobanteProveedor } from '../comprobantes-proveedor/comprobante-proveedor.entity';
import { facturasPorCubrir, type FacturaPorCubrir } from '../comprobantes-proveedor/comprobantes-proveedor.asociaciones';
import { denominacionDe } from '../comprobantes-proveedor/comprobantes-proveedor.denominacion';
import { claveDeLineaFactura } from '../comprobantes-proveedor/comprobantes-proveedor.grupos';
import { imputacionService } from '../comprobantes-proveedor/comprobantes-proveedor.imputacion';
import type { LineaComprobanteProveedor } from '../comprobantes-proveedor/linea-comprobante-proveedor.entity';
import type { LineaOrdenCompra } from '../ordenes-compra/linea-orden-compra.entity';
import { capacidadesDeLineas, ESTADOS_CON_PENDIENTE } from '../ordenes-compra/ordenes-compra.cantidades';
import { ordenesCompraService, type OrdenParaRecibir } from '../ordenes-compra/ordenes-compra.service';
import type { OrdenPorRecibirPaginaDto } from '../ordenes-compra/ordenes-compra.schemas';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { TipoProducto } from '../productos/producto.entity';
import type { Proveedor } from '../proveedores/proveedor.entity';
import { proveedoresService } from '../proveedores/proveedores.service';
import { MovimientoStock, TipoMovimientoStock } from '../stock/movimiento-stock.entity';
import { stockService } from '../stock/stock.service';
import { aprobarExcesos } from '../tolerancias-compra/tolerancias-compra.aprobacion';
import { Usuario } from '../usuarios/usuario.entity';
import { EstadoProducto, LineaRecepcion, ResolucionIncidencia } from './linea-recepcion.entity';
import { RecepcionMercaderia } from './recepcion-mercaderia.entity';
import { lineaDeItem } from './recepciones.consumo';
import { ERRORES } from './recepciones.errors';
import {
  agruparItems,
  claveDeItem,
  claveDeLinea,
  resolucionesPermitidas,
  tieneIncidencia,
  type Item,
  type LineaDeItem,
} from './recepciones.items';
import type {
  FacturaPorRecibirPaginaDto,
  IncidenciaPaginaDto,
  RecepcionAltaDto,
  RecepcionPaginaDto,
  ResolucionDto,
  VarianteRecepcionPaginaDto,
} from './recepciones.schemas';

/** Línea guardada con los datos de su ítem, para la ficha y las incidencias. */
export interface LineaConItem {
  linea: LineaRecepcion;
  item: Item<LineaDeItem>;
  /** La forma de la línea dentro de su ítem. */
  propia: LineaDeItem;
}

/** Recepción con sus líneas agrupadas en ítems y los movimientos de stock que generó. */
export interface DetalleRecepcion {
  recepcion: RecepcionMercaderia;
  lineas: LineaConItem[];
  movimientos: MovimientoStock[];
}

/** Factura que espera un remito, con lo que admite cada una de sus líneas. */
export interface FacturaPorRecibir {
  factura: ComprobanteProveedor;
  /** `porConsumir`: lo que todavía admite su línea de orden, que limita un sobrante. */
  lineas: { linea: LineaComprobanteProveedor; sinCubrir: number; porConsumir: number }[];
}

const POBLAR_FILA = ['proveedor', 'ordenes', 'facturas', 'lineas.lineaOrden.orden', 'usuarioRecepcion'] as const;
const POBLAR_DETALLE = [
  'proveedor',
  'ordenes',
  'facturas',
  'usuarioRecepcion',
  'usuarioAprobacion',
  'lineas.variante.producto',
  'lineas.lineaOrden.orden',
  'lineas.usuarioResolucion',
] as const;

/**
 * Cada lectura ve lo último confirmado. Con el nivel por defecto de MySQL, una recepción que esperó el bloqueo de una
 * orden seguiría viendo lo consumido antes de esperar (`ordenesCompraService.paraRecibir`).
 */
const TRANSACCION = { isolationLevel: IsolationLevel.READ_COMMITTED };

/** Si el alta falló porque otra recepción simultánea tomó el mismo número de remito del proveedor. */
function esRemitoRepetido(error: unknown): boolean {
  return error instanceof UniqueConstraintViolationException && error.message.includes('numero_remito_proveedor');
}

/** Ítems de una recepción guardada, con cada línea en el suyo. Requiere las líneas cargadas. */
function lineasConItem(recepcion: RecepcionMercaderia): LineaConItem[] {
  const lineas = recepcion.lineas.getItems();
  const propias = new Map(lineas.map((linea) => [linea, lineaDeItem(linea)]));
  const items = agruparItems([...propias.values()]);
  const itemDe = new Map(items.flatMap((item) => item.lineas.map((propia) => [propia, item] as const)));
  return lineas.map((linea) => {
    const propia = propias.get(linea)!;
    return { linea, propia, item: itemDe.get(propia)! };
  });
}

/** Incidencias sin resolver de una recepción guardada. */
export function incidenciasPendientes(recepcion: RecepcionMercaderia): number {
  return lineasConItem(recepcion).filter(
    ({ propia, item }) => propia.resolucion === null && tieneIncidencia(propia, item),
  ).length;
}

/**
 * Líneas con incidencias sin resolver, y sus recepciones (decisiones de implementación, RECEPCIÓN_MERCADERÍA): las no conformes
 * y las conformes cuyo ítem recibió menos de lo que dice el remito. La línea CONFORME es siempre la principal de su
 * ítem: el faltante de un ítem sin conforme queda en su línea no conforme, que ya figura. Es la misma regla de
 * `tieneIncidencia`, en SQL para filtrar antes de paginar.
 */
async function incidenciasSinResolver(): Promise<{ lineas: number[]; recepciones: number[] }> {
  const filas: { id: number; recepcion_id: number }[] = await em().getConnection().execute(
    `select l.id, l.recepcion_id from linea_recepcion l
      where l.resolucion is null
        and (l.estado_producto <> ?
             or l.cantidad_remito > (
                  select coalesce(sum(i.cantidad_recibida), 0) from linea_recepcion i
                   where i.recepcion_id = l.recepcion_id
                     and ((l.linea_orden_id is not null and i.linea_orden_id = l.linea_orden_id)
                          or (l.linea_orden_id is null and i.linea_orden_id is null and i.variante_id = l.variante_id))))`,
    [EstadoProducto.CONFORME],
  );
  return {
    lineas: filas.map((fila) => Number(fila.id)),
    recepciones: [...new Set(filas.map((fila) => Number(fila.recepcion_id)))],
  };
}

/** Lista para un `$in` que no puede ir vacía: sin valores, ningún id coincide. */
function alMenosUno(ids: number[]): number[] {
  return ids.length > 0 ? ids : [0];
}

/** Línea del alta, en la forma de su ítem, con su posición en el cuerpo para los errores. */
interface LineaAlta extends LineaDeItem {
  indice: number;
  variante: ProductoVariante;
  lineaOrden: LineaOrdenCompra | null;
  /**
   * Lo que puede tomar el ítem: contra órdenes, lo que le queda por consumir a su línea de orden; contra facturas, además,
   * lo que les falta cubrir. Nulo en una variante que no figura en las órdenes y en una recepción sin orden.
   */
  disponible: number | null;
  observacion: string | null;
}

/** Lo que resuelve una línea del alta según el documento que invoca la recepción. */
type Resuelta = Pick<LineaAlta, 'variante' | 'lineaOrden' | 'disponible'>;
type LineaDto = RecepcionAltaDto['lineas'][number];

const campoDeLinea = (indice: number, nombre: string) => `lineas.${indice}.${nombre}`;

/**
 * Líneas contra órdenes o sin asociación (decisiones de implementación, RECEPCIÓN_MERCADERÍA): cada una con su línea de
 * orden, de las órdenes asociadas y de su variante, o con una variante de bien del proveedor que no figura en esas
 * órdenes (RNS-REC-04).
 */
async function contraOrdenes(
  dto: RecepcionAltaDto,
  proveedor: Proveedor,
  ordenes: OrdenParaRecibir[],
): Promise<(linea: LineaDto, indice: number) => Resuelta> {
  const lineasDeOrden = new Map(
    ordenes.flatMap(({ capacidades }) => [...capacidades].map(([linea, capacidad]) => [linea.id, { linea, capacidad }])),
  );
  const variantesEnOrdenes = new Set([...lineasDeOrden.values()].map(({ linea }) => linea.variante.id));

  const sinOrden = dto.lineas.filter((linea) => linea.lineaOrdenId === null).map((linea) => linea.varianteId);
  const variantes = new Map(
    (
      await em().find(
        ProductoVariante,
        { id: { $in: [...new Set(sinOrden)] } },
        { populate: ['producto', 'producto.proveedores'] },
      )
    ).map((variante) => [variante.id, variante]),
  );

  return (linea, indice) => {
    if (linea.lineaOrdenId !== null) {
      const deOrden = lineasDeOrden.get(linea.lineaOrdenId);
      if (!deOrden || deOrden.linea.variante.id !== linea.varianteId) {
        throw new ApiError(ERRORES.LINEA_ORDEN_INVALIDA, { campo: campoDeLinea(indice, 'lineaOrdenId') });
      }
      return {
        variante: deOrden.linea.variante,
        lineaOrden: deOrden.linea,
        disponible: deOrden.capacidad.porConsumir,
      };
    }
    const variante = variantes.get(linea.varianteId);
    const disponible =
      variante?.activo &&
      variante.producto.activo &&
      variante.producto.tipo === TipoProducto.BIEN &&
      variante.producto.proveedores.getItems().some((p) => p.id === proveedor.id);
    if (!variante || !disponible) {
      throw new ApiError(ERRORES.VARIANTE_NO_DISPONIBLE, { campo: campoDeLinea(indice, 'varianteId') });
    }
    if (variantesEnOrdenes.has(variante.id)) {
      throw new ApiError(ERRORES.VARIANTE_EN_ORDEN, { campo: campoDeLinea(indice, 'varianteId') });
    }
    return { variante, lineaOrden: null, disponible: null };
  };
}

/**
 * Líneas contra facturas que llegaron antes que el remito (decisiones de implementación, RECEPCIÓN_MERCADERÍA): cada una
 * corresponde a una línea de las facturas asociadas y toma su línea de orden. Un mismo ítem puede estar en varias: lo
 * que les falta cubrir se suma, y la línea de orden puede tener además cantidad por consumir.
 */
function contraFacturas(
  facturas: FacturaPorCubrir[],
  ordenes: OrdenParaRecibir[],
): (linea: LineaDto, indice: number) => Resuelta {
  const porConsumir = new Map(
    ordenes.flatMap(({ capacidades }) => [...capacidades].map(([linea, capacidad]) => [linea.id, capacidad.porConsumir])),
  );
  const clave = (lineaOrdenId: number | null, varianteId: number) => `${lineaOrdenId ?? ''}|${varianteId}`;
  const facturadas = new Map<string, Resuelta & { disponible: number }>();
  for (const { factura, lineas } of facturas) {
    for (const linea of factura.lineas.getItems()) {
      const propia = clave(linea.lineaOrden?.id ?? null, linea.variante.id);
      const resuelta = facturadas.get(propia) ?? {
        variante: linea.variante,
        lineaOrden: linea.lineaOrden ?? null,
        disponible: linea.lineaOrden ? (porConsumir.get(linea.lineaOrden.id) ?? 0) : 0,
      };
      resuelta.disponible += lineas.find((l) => l.linea === linea)?.sinCubrir ?? 0;
      facturadas.set(propia, resuelta);
    }
  }
  return (linea, indice) => {
    const facturada = facturadas.get(clave(linea.lineaOrdenId, linea.varianteId));
    if (!facturada) throw new ApiError(ERRORES.LINEA_FACTURA_INVALIDA, { campo: campoDeLinea(indice, 'varianteId') });
    return facturada;
  };
}

/**
 * Líneas del alta, cada una con alguna cantidad y sin repetir su ítem y su estado. Cada error apunta al campo de su
 * línea.
 */
function resolverLineas(dto: RecepcionAltaDto, resolver: (linea: LineaDto, indice: number) => Resuelta): LineaAlta[] {
  const vistas = new Set<string>();
  return dto.lineas.map((linea, indice): LineaAlta => {
    const resuelta = resolver(linea, indice);
    if (linea.cantidadRemito === 0 && linea.cantidadRecibida === 0) {
      throw new ApiError(ERRORES.LINEA_SIN_CANTIDAD, { campo: campoDeLinea(indice, 'cantidadRecibida') });
    }
    const alta: LineaAlta = {
      ...resuelta,
      indice,
      lineaOrdenId: linea.lineaOrdenId,
      varianteId: linea.varianteId,
      estado: linea.estadoProducto,
      cantidadRemito: linea.cantidadRemito,
      cantidadRecibida: linea.cantidadRecibida,
      resolucion: null,
      observacion: linea.observacion,
    };
    const clave = claveDeLinea(alta);
    if (vistas.has(clave)) {
      throw new ApiError(ERRORES.LINEA_REPETIDA, { campo: campoDeLinea(indice, 'estadoProducto') });
    }
    vistas.add(clave);
    return alta;
  });
}

/**
 * Controla cada ítem (decisiones de implementación, RECEPCIÓN_MERCADERÍA): la cantidad del remito va solo en su línea
 * principal (RNS-REC-08), el sobrante cabe en lo disponible y, contra órdenes, la cantidad del remito no supera lo que
 * queda por consumir. Devuelve los excesos sobre la tolerancia de cantidad; una variante que no figura en las órdenes
 * asociadas la supera siempre. Sin órdenes asociadas no hay tolerancia: contra facturas, la diferencia queda en la
 * imputación.
 */
function controlarItems(items: Item<LineaAlta>[], conOrdenes: boolean): ExcesoTolerancia[] {
  const excesos: ExcesoTolerancia[] = [];
  for (const item of items) {
    const otra = item.lineas.find((linea) => linea !== item.principal && linea.cantidadRemito > 0);
    if (otra) throw new ApiError(ERRORES.REMITO_EN_OTRA_LINEA, { campo: `lineas.${otra.indice}.cantidadRemito` });

    const principal = item.principal;
    const disponible = principal.disponible ?? 0;
    if (item.sobrante > 0 && (principal.disponible === null || item.recibida > disponible)) {
      throw new ApiError(ERRORES.SOBRANTE_NO_ADMITIDO, { campo: `lineas.${principal.indice}.cantidadRecibida` });
    }
    if (!conOrdenes) continue;
    if (item.remito > disponible) {
      excesos.push({
        campo: `lineas.${principal.indice}.cantidadRemito`,
        maximo: disponible,
        exceso: item.remito - disponible,
      });
    }
  }
  return excesos;
}

/**
 * Un alta dentro de su transacción (decisiones de implementación, RECEPCIÓN_MERCADERÍA). Devuelve el id de la recepción.
 */
async function registrar(dto: RecepcionAltaDto, permisos: readonly Permiso[]): Promise<number> {
  const usuarioId = contextoSesion.usuarioId();
  if (usuarioId === null) throw new Error('El registro de una recepción requiere una sesión.');

  // El proveedor, antes que las demás filas: la imputación de sus facturas depende de la recepción
  const proveedor = await proveedoresService.bloquear(dto.proveedorId);
  if (!proveedor?.activo) throw new ApiError(ERRORES.PROVEEDOR_NO_DISPONIBLE, { campo: 'proveedorId' });
  if (dto.fechaRecepcion > diaEnArgentina()) throw new ApiError(ERRORES.FECHA_FUTURA, { campo: 'fechaRecepcion' });
  if ((await em().count(RecepcionMercaderia, { proveedor, numeroRemitoProveedor: dto.numeroRemito })) > 0) {
    throw new ApiError(ERRORES.REMITO_DUPLICADO, { campo: 'numeroRemito' });
  }
  if (dto.ordenIds.length > 0 && dto.facturaIds.length > 0) {
    throw new ApiError(ERRORES.ASOCIACION_MIXTA, { campo: 'facturaIds' });
  }
  if (dto.ordenIds.length + dto.facturaIds.length === 0 && !permisos.includes('compras:registrar-sin-orden')) {
    throw new ApiError(ERRORES.SIN_ORDEN_NO_PERMITIDA, { campo: 'ordenIds' });
  }

  const porCubrir = dto.facturaIds.length > 0 ? await facturasPorCubrir(proveedor.id) : [];
  const facturas = dto.facturaIds.map((id, indice) => {
    const encontrada = porCubrir.find(({ factura }) => factura.id === id);
    if (!encontrada) throw new ApiError(ERRORES.FACTURA_NO_DISPONIBLE, { campo: `facturaIds.${indice}` });
    return encontrada;
  });

  // Las líneas de las órdenes quedan bloqueadas hasta el fin de la transacción
  const ordenes = await ordenesCompraService.paraRecibir(
    facturas.length > 0 ? [...new Set(facturas.map(({ factura }) => factura.orden!.id))] : dto.ordenIds,
  );
  dto.ordenIds.forEach((id, indice) => {
    const orden = ordenes.find((candidata) => candidata.orden.id === id);
    if (!orden || orden.orden.proveedor.id !== proveedor.id || !orden.recibe) {
      throw new ApiError(ERRORES.ORDEN_NO_DISPONIBLE, { campo: `ordenIds.${indice}` });
    }
  });

  const lineas = resolverLineas(
    dto,
    facturas.length > 0 ? contraFacturas(facturas, ordenes) : await contraOrdenes(dto, proveedor, ordenes),
  );
  dto.ordenIds.forEach((id, indice) => {
    if (!lineas.some((linea) => linea.lineaOrden?.orden.id === id)) {
      throw new ApiError(ERRORES.ORDEN_SIN_LINEAS, { campo: `ordenIds.${indice}` });
    }
  });

  facturas.forEach(({ factura }, indice) => {
    const propias = new Set(factura.lineas.getItems().map(claveDeLineaFactura));
    if (!lineas.some((linea) => propias.has(claveDeItem(linea)))) {
      throw new ApiError(ERRORES.FACTURA_SIN_LINEAS, { campo: `facturaIds.${indice}` });
    }
  });

  const excesos = controlarItems(agruparItems(lineas), dto.ordenIds.length > 0);
  const motivoAprobacion = aprobarExcesos(excesos, dto.motivoAprobacion, permisos, ERRORES);

  const usuario = em().getReference(Usuario, usuarioId);
  const recepcion = em().create(RecepcionMercaderia, {
    numeroRemitoProveedor: dto.numeroRemito,
    fechaRecepcion: dto.fechaRecepcion,
    observacionesGenerales: dto.observaciones,
    remitoPdf: null,
    fechaAprobacion: motivoAprobacion ? new Date() : null,
    motivoAprobacion,
    proveedor,
    usuarioRecepcion: usuario,
    usuarioAprobacion: motivoAprobacion ? usuario : null,
  });
  // Contra facturas, la orden ya está consumida: la recepción no se asocia con ella
  if (facturas.length > 0) recepcion.facturas.add(facturas.map(({ factura }) => factura));
  else recepcion.ordenes.add(ordenes.map(({ orden }) => orden));

  const recibidas = new Map<number, number>();
  const ingresos: { linea: LineaAlta; guardada: LineaRecepcion }[] = [];
  for (const linea of lineas) {
    const guardada = em().create(LineaRecepcion, {
      recepcion,
      variante: linea.variante,
      lineaOrden: linea.lineaOrden,
      cantidadSolicitada: linea.lineaOrden?.cantidadSolicitada ?? 0,
      cantidadRemito: linea.cantidadRemito,
      cantidadRecibida: linea.cantidadRecibida,
      estadoProducto: linea.estado,
      observacionesLinea: linea.observacion,
      fechaEntregaComprometida: null,
      resolucion: null,
      fechaResolucion: null,
      observacionResolucion: null,
      usuarioResolucion: null,
    });
    // Reemplaza RNS-REC-03: solo las unidades conformes entran al stock al registrarse
    if (linea.estado !== EstadoProducto.CONFORME || linea.cantidadRecibida === 0) continue;
    ingresos.push({ linea, guardada });
    if (linea.lineaOrden) recibidas.set(linea.lineaOrden.id, linea.cantidadRecibida);
  }
  await em().flush();

  // En orden de variante, para que dos operaciones simultáneas bloqueen el stock en el mismo orden
  ingresos.sort((a, b) => a.linea.varianteId - b.linea.varianteId);
  for (const { linea, guardada } of ingresos) {
    await stockService.registrarMovimiento({
      variante: linea.variante,
      tipo: TipoMovimientoStock.ENTRADA_COMPRA,
      cantidad: linea.cantidadRecibida,
      lineaRecepcion: guardada,
    });
  }
  ordenesCompraService.registrarRecepcion(
    ordenes.map(({ orden }) => orden),
    recibidas,
  );
  await em().flush();
  if (facturas.length > 0) await imputacionService.recalcular({ recepciones: [recepcion.id] });
  return recepcion.id;
}

/**
 * Recepción de mercadería con el remito del proveedor (CUU4.1 a 4.4): registro, consulta, archivo del remito y
 * resolución de sus incidencias.
 */
export const recepcionesService = {
  async listar(query: RecepcionPaginaDto) {
    const condiciones: FilterQuery<RecepcionMercaderia>[] = [];
    if (query.proveedorId !== undefined) condiciones.push({ proveedor: query.proveedorId });
    if (query.desde) condiciones.push({ fechaRecepcion: { $gte: query.desde } });
    if (query.hasta) condiciones.push({ fechaRecepcion: { $lte: query.hasta } });
    if (query.conIncidencias) {
      const { recepciones } = await incidenciasSinResolver();
      condiciones.push({ id: { $in: alMenosUno(recepciones) } });
    }
    if (query.q) {
      const patron = `%${escaparLike(query.q)}%`;
      condiciones.push({
        $or: [{ numeroRemitoProveedor: { $like: patron } }, { proveedor: { razonSocial: { $like: patron } } }],
      });
    }
    return paginar(em(), RecepcionMercaderia, query, {
      where: { $and: condiciones } as FilterQuery<RecepcionMercaderia>,
      populate: [...POBLAR_FILA],
      ordenes: {
        fecha: (direccion) => ({ fechaRecepcion: direccion }),
        remito: (direccion) => ({ numeroRemitoProveedor: direccion }),
        proveedor: (direccion) => ({ proveedor: { razonSocial: direccion } }),
      },
    });
  },

  /** Recepción con sus órdenes, sus facturas, sus líneas con su resolución y los movimientos de stock que generó. */
  async obtener(id: number): Promise<DetalleRecepcion> {
    const recepcion = await buscarOFallar(RecepcionMercaderia, id, { populate: [...POBLAR_DETALLE], refresh: true });
    const movimientos = await em().find(
      MovimientoStock,
      { lineaRecepcion: { recepcion: id } },
      { populate: ['variante.producto', 'usuario', 'lineaRecepcion'], orderBy: { id: 'asc' }, refresh: true },
    );
    return { recepcion, lineas: lineasConItem(recepcion), movimientos };
  },

  /**
   * Registra una recepción (CUU4.1 a 4.3; decisiones de implementación, RECEPCIÓN_MERCADERÍA): en una sola operación,
   * contra las órdenes que consume o contra las facturas que llegaron antes, con las líneas de orden bloqueadas, ingresa al stock las unidades conformes, suma lo recibido en las órdenes y
   * actualiza su estado. Una tolerancia superada se registra solo con `compras:aprobar-tolerancia` y un motivo.
   */
  async crear(dto: RecepcionAltaDto, permisos: readonly Permiso[]): Promise<DetalleRecepcion> {
    let id: number;
    try {
      id = await em().transactional(() => registrar(dto, permisos), TRANSACCION);
    } catch (error) {
      if (esRemitoRepetido(error)) throw new ApiError(ERRORES.REMITO_DUPLICADO, { campo: 'numeroRemito' });
      throw error;
    }
    return recepcionesService.obtener(id);
  },

  /** Órdenes del proveedor que pueden recibir un remito, con lo que admite cada línea. */
  ordenesPorRecibir(query: OrdenPorRecibirPaginaDto) {
    return ordenesCompraService.ordenesPorRecibir(query);
  },

  /**
   * Facturas del proveedor que esperan un remito (decisiones de implementación, RECEPCIÓN_MERCADERÍA), con lo que le
   * falta cubrir a cada línea y lo que todavía admite su línea de orden. Búsqueda por número (`q`). Lo que falta cubrir
   * sale de la imputación, que la base no calcula: se filtra antes de paginar.
   */
  async facturasPorRecibir(query: FacturaPorRecibirPaginaDto): Promise<Pagina<FacturaPorRecibir>> {
    const texto = query.q?.toLowerCase() ?? '';
    const candidatas = (await facturasPorCubrir(query.proveedorId)).filter(({ factura }) =>
      denominacionDe(factura).toLowerCase().includes(texto),
    );
    if (query.direccion === 'desc') candidatas.reverse();
    const pagina = paginarLista(candidatas, query);
    const deOrden = pagina.datos.flatMap(({ lineas }) =>
      lineas.flatMap(({ linea }) => (linea.lineaOrden ? [linea.lineaOrden] : [])),
    );
    const capacidades = new Map(
      [...(await capacidadesDeLineas([...new Set(deOrden)]))].map(([linea, capacidad]) => [linea.id, capacidad]),
    );
    return {
      ...pagina,
      datos: pagina.datos.map(({ factura, lineas }) => ({
        factura,
        lineas: lineas.map((linea) => ({
          ...linea,
          porConsumir: capacidades.get(linea.linea.lineaOrden?.id ?? 0)?.porConsumir ?? 0,
        })),
      })),
    };
  },

  /** Variantes de bienes del proveedor, para agregar una que no figura en las órdenes (RNS-REC-04). */
  variantes(query: VarianteRecepcionPaginaDto) {
    return ordenesCompraService.variantesElegibles({ ...query, tipo: TipoProducto.BIEN, soloBajoMinimo: false });
  },

  /**
   * Incidencias sin resolver (CUU4.4): líneas no conformes y faltantes según el remito, con su recepción, su proveedor,
   * su orden y su variante. Las más recientes primero.
   */
  async incidencias(query: IncidenciaPaginaDto) {
    const { lineas } = await incidenciasSinResolver();
    const condiciones: FilterQuery<LineaRecepcion>[] = [{ id: { $in: alMenosUno(lineas) } }];
    if (query.proveedorId !== undefined) condiciones.push({ recepcion: { proveedor: query.proveedorId } });
    if (query.recepcionId !== undefined) condiciones.push({ recepcion: query.recepcionId });
    const pagina = await paginar(em(), LineaRecepcion, query, {
      where: { $and: condiciones } as FilterQuery<LineaRecepcion>,
      populate: ['recepcion.proveedor', 'recepcion.lineas', 'variante.producto', 'lineaOrden.orden'],
      ordenes: { fecha: (direccion) => ({ recepcion: { fechaRecepcion: direccion, id: direccion } }) },
    });
    const items = new Map<RecepcionMercaderia, LineaConItem[]>();
    const datos = pagina.datos.map((linea) => {
      if (!items.has(linea.recepcion)) items.set(linea.recepcion, lineasConItem(linea.recepcion));
      return items.get(linea.recepcion)!.find((conItem) => conItem.linea === linea)!;
    });
    return { ...pagina, datos };
  },

  /**
   * Resuelve la incidencia de una línea (CUU4.4; RNS-REC-06; decisiones de implementación, RECEPCIÓN_MERCADERÍA). Una
   * sola vez y sin edición posterior. ACEPTADO en una línea no conforme ingresa sus unidades al stock y las suma a lo
   * recibido en la orden; ESPERAR_REPOSICION libera lo no recibido para que otro remito lo consuma; las demás solo
   * registran la resolución.
   */
  async resolver(lineaId: number, dto: ResolucionDto): Promise<DetalleRecepcion> {
    const usuarioId = contextoSesion.usuarioId();
    if (usuarioId === null) throw new Error('La resolución de una incidencia requiere una sesión.');
    const { recepcion: destino } = await buscarOFallar(LineaRecepcion, lineaId, { populate: ['recepcion'] });
    const recepcionId = await em().transactional(async () => {
      // El proveedor, antes que las demás filas, en el mismo orden que el registro de una recepción o de un comprobante
      await proveedoresService.bloquear(destino.proveedor.id);
      // La línea bloqueada impide que dos resoluciones simultáneas se registren las dos
      const bloqueada = await em().findOneOrFail(
        LineaRecepcion,
        { id: lineaId },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      );
      const recepcion = await em().findOneOrFail(
        RecepcionMercaderia,
        { id: bloqueada.recepcion.id },
        { populate: ['lineas.variante', 'lineas.lineaOrden.orden'], refresh: true },
      );
      const { linea, propia, item } = lineasConItem(recepcion).find((conItem) => conItem.linea.id === lineaId)!;

      if (!tieneIncidencia(propia, item)) throw new ApiError(ERRORES.SIN_INCIDENCIA);
      if (linea.resolucion) throw new ApiError(ERRORES.YA_RESUELTA);
      if (!resolucionesPermitidas(propia, item).includes(dto.resolucion)) {
        throw new ApiError(ERRORES.RESOLUCION_NO_PERMITIDA, { campo: 'resolucion' });
      }

      // La orden se bloquea antes que el stock, en el mismo orden que el registro de una recepción
      const ordenes = linea.lineaOrden ? await ordenesCompraService.paraRecibir([linea.lineaOrden.orden.id]) : [];
      const esperar = dto.resolucion === ResolucionIncidencia.ESPERAR_REPOSICION;
      if (esperar) {
        if (dto.fechaEntregaComprometida! < diaEnArgentina()) {
          throw new ApiError(ERRORES.FECHA_COMPROMETIDA_ANTERIOR, { campo: 'fechaEntregaComprometida' });
        }
        // La reposición llega en otro remito: la orden tiene que seguir admitiéndolos
        if (linea.lineaOrden && !ESTADOS_CON_PENDIENTE.includes(linea.lineaOrden.orden.estado)) {
          throw new ApiError(ERRORES.ORDEN_CERRADA, { campo: 'resolucion' });
        }
      }

      const ingresa =
        dto.resolucion === ResolucionIncidencia.ACEPTADO &&
        linea.estadoProducto !== EstadoProducto.CONFORME &&
        linea.cantidadRecibida > 0;
      if (ingresa) {
        await stockService.registrarMovimiento({
          variante: linea.variante,
          tipo: TipoMovimientoStock.ENTRADA_COMPRA,
          cantidad: linea.cantidadRecibida,
          lineaRecepcion: linea,
        });
        if (linea.lineaOrden) {
          ordenesCompraService.registrarRecepcion(
            ordenes.map(({ orden }) => orden),
            new Map([[linea.lineaOrden.id, linea.cantidadRecibida]]),
          );
        }
      }

      linea.resolucion = dto.resolucion;
      linea.fechaEntregaComprometida = esperar ? dto.fechaEntregaComprometida! : null;
      linea.fechaResolucion = new Date();
      linea.observacionResolucion = dto.observacion;
      linea.usuarioResolucion = em().getReference(Usuario, usuarioId);
      await em().flush();
      // Lo liberado no se factura de nuevo: cambia lo que los remitos de la línea tienen por facturar
      if (esperar && linea.lineaOrden) await imputacionService.recalcularLineaDeOrden(linea.lineaOrden.id);
      return recepcion.id;
    }, TRANSACCION);
    return recepcionesService.obtener(recepcionId);
  },

  /**
   * Adjunta el archivo del remito, PDF o imagen validado por su contenido (decisiones de implementación,
   * RECEPCIÓN_MERCADERÍA). Una sola vez: no se reemplaza.
   */
  async adjuntarRemito(id: number, contenido: unknown): Promise<DetalleRecepcion> {
    const tipo = tipoDeDocumento(contenido);
    if (!tipo) throw new ApiError(ERRORES.REMITO_FORMATO);
    await em().transactional(async () => {
      const recepcion = await em().findOneOrFail(
        RecepcionMercaderia,
        { id },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      );
      if (recepcion.remitoPdf) throw new ApiError(ERRORES.REMITO_YA_ADJUNTO);
      const { clave } = await archivosService.guardar(contenido as Buffer, tipo);
      recepcion.remitoPdf = clave;
      await em().flush();
    });
    return recepcionesService.obtener(id);
  },

  /** Archivo del remito para descargar; 404 si la recepción no lo tiene. */
  async archivoRemito(id: number): Promise<DocumentoAdjunto> {
    const recepcion = await buscarOFallar(RecepcionMercaderia, id, { refresh: true });
    const archivo = recepcion.remitoPdf ? await archivosService.obtener(recepcion.remitoPdf) : null;
    if (!archivo) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
    const numero = recepcion.numeroRemitoProveedor.replace(/[^\w-]+/g, '-');
    return { contenido: archivo.contenido, tipo: archivo.tipo, nombre: `remito-${numero}.${extensionDeDocumento(archivo.tipo)}` };
  },
};
