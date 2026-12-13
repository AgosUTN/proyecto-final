import { IsolationLevel, LockMode, UniqueConstraintViolationException, type FilterQuery } from '@mikro-orm/mysql';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import type { Permiso } from '../../shared/auth/permisos';
import { em } from '../../shared/db/orm';
import { diaEnArgentina } from '../../shared/fecha';
import { ApiError, ERRORES_GENERALES, type ExcesoTolerancia } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { escaparLike, paginar } from '../../shared/http/paginacion';
import { archivosService } from '../archivos/archivos.service';
import type { LineaOrdenCompra } from '../ordenes-compra/linea-orden-compra.entity';
import { ESTADOS_CON_PENDIENTE, type CapacidadLinea } from '../ordenes-compra/ordenes-compra.cantidades';
import { ordenesCompraService, type OrdenParaRecibir } from '../ordenes-compra/ordenes-compra.service';
import type { OrdenPorRecibirPaginaDto } from '../ordenes-compra/ordenes-compra.schemas';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { TipoProducto } from '../productos/producto.entity';
import { tipoDeImagen } from '../productos/productos.fotos';
import { Proveedor } from '../proveedores/proveedor.entity';
import { MovimientoStock, TipoMovimientoStock } from '../stock/movimiento-stock.entity';
import { stockService } from '../stock/stock.service';
import { Usuario } from '../usuarios/usuario.entity';
import { EstadoProducto, LineaRecepcion, ResolucionIncidencia } from './linea-recepcion.entity';
import { RecepcionMercaderia } from './recepcion-mercaderia.entity';
import { lineaDeItem } from './recepciones.consumo';
import { ERRORES } from './recepciones.errors';
import {
  agruparItems,
  claveDeLinea,
  resolucionesPermitidas,
  tieneIncidencia,
  type Item,
  type LineaDeItem,
} from './recepciones.items';
import type {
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

/** Archivo del remito, con el nombre con el que se descarga. */
export interface ArchivoDeRemito {
  contenido: Buffer;
  tipo: string;
  nombre: string;
}

const POBLAR_FILA = ['proveedor', 'ordenes', 'lineas', 'usuarioRecepcion'] as const;
const POBLAR_DETALLE = [
  'proveedor',
  'ordenes',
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

/** Tipos del archivo del remito: PDF o imagen. */
export const TIPOS_REMITO = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
const EXTENSIONES: Record<(typeof TIPOS_REMITO)[number], string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Tipo real del archivo del remito según sus primeros bytes, sin confiar en el que declara el navegador. */
function tipoDeRemito(contenido: unknown): (typeof TIPOS_REMITO)[number] | null {
  if (!Buffer.isBuffer(contenido)) return null;
  if (contenido.length >= 5 && contenido.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return tipoDeImagen(contenido);
}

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
  capacidad: CapacidadLinea | null;
  observacion: string | null;
}

/**
 * Resuelve las líneas del alta (decisiones de implementación, RECEPCIÓN_MERCADERÍA): cada una con su línea de orden, de
 * las órdenes asociadas y de su variante, o con una variante de bien del proveedor que no figura en esas órdenes; con
 * alguna cantidad, y sin repetir su ítem y su estado. Cada error apunta al campo de su línea.
 */
async function resolverLineas(
  dto: RecepcionAltaDto,
  proveedor: Proveedor,
  ordenes: OrdenParaRecibir[],
): Promise<LineaAlta[]> {
  const campo = (indice: number, nombre: string) => `lineas.${indice}.${nombre}`;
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

  const vistas = new Set<string>();
  return dto.lineas.map((linea, indice): LineaAlta => {
    let resuelta: Pick<LineaAlta, 'variante' | 'lineaOrden' | 'capacidad'>;
    if (linea.lineaOrdenId !== null) {
      const deOrden = lineasDeOrden.get(linea.lineaOrdenId);
      if (!deOrden || deOrden.linea.variante.id !== linea.varianteId) {
        throw new ApiError(ERRORES.LINEA_ORDEN_INVALIDA, { campo: campo(indice, 'lineaOrdenId') });
      }
      resuelta = { variante: deOrden.linea.variante, lineaOrden: deOrden.linea, capacidad: deOrden.capacidad };
    } else {
      // RNS-REC-04: una variante que no figura en las órdenes, de un bien activo del proveedor
      const variante = variantes.get(linea.varianteId);
      const disponible =
        variante?.activo &&
        variante.producto.activo &&
        variante.producto.tipo === TipoProducto.BIEN &&
        variante.producto.proveedores.getItems().some((p) => p.id === proveedor.id);
      if (!variante || !disponible) {
        throw new ApiError(ERRORES.VARIANTE_NO_DISPONIBLE, { campo: campo(indice, 'varianteId') });
      }
      if (variantesEnOrdenes.has(variante.id)) {
        throw new ApiError(ERRORES.VARIANTE_EN_ORDEN, { campo: campo(indice, 'varianteId') });
      }
      resuelta = { variante, lineaOrden: null, capacidad: null };
    }
    if (linea.cantidadRemito === 0 && linea.cantidadRecibida === 0) {
      throw new ApiError(ERRORES.LINEA_SIN_CANTIDAD, { campo: campo(indice, 'cantidadRecibida') });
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
    if (vistas.has(clave)) throw new ApiError(ERRORES.LINEA_REPETIDA, { campo: campo(indice, 'estadoProducto') });
    vistas.add(clave);
    return alta;
  });
}

/**
 * Controla cada ítem (decisiones de implementación, RECEPCIÓN_MERCADERÍA): la cantidad del remito va solo en su línea
 * principal (RNS-REC-08), el sobrante cabe en lo que admite la tolerancia de la orden y la cantidad del remito no supera
 * lo que le queda por consumir. Devuelve los excesos sobre la tolerancia de cantidad; una variante que no figura en las
 * órdenes asociadas la supera siempre, salvo en una recepción sin orden, que no la controla.
 */
function controlarItems(items: Item<LineaAlta>[], conOrdenes: boolean): ExcesoTolerancia[] {
  const excesos: ExcesoTolerancia[] = [];
  for (const item of items) {
    const otra = item.lineas.find((linea) => linea !== item.principal && linea.cantidadRemito > 0);
    if (otra) throw new ApiError(ERRORES.REMITO_EN_OTRA_LINEA, { campo: `lineas.${otra.indice}.cantidadRemito` });

    const principal = item.principal;
    const disponible = principal.capacidad?.porConsumir ?? 0;
    if (item.sobrante > 0 && (principal.capacidad === null || item.recibida > disponible)) {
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

  const proveedor = await em().findOne(Proveedor, { id: dto.proveedorId });
  if (!proveedor?.activo) throw new ApiError(ERRORES.PROVEEDOR_NO_DISPONIBLE, { campo: 'proveedorId' });
  if (dto.fechaRecepcion > diaEnArgentina()) throw new ApiError(ERRORES.FECHA_FUTURA, { campo: 'fechaRecepcion' });
  if ((await em().count(RecepcionMercaderia, { proveedor, numeroRemitoProveedor: dto.numeroRemito })) > 0) {
    throw new ApiError(ERRORES.REMITO_DUPLICADO, { campo: 'numeroRemito' });
  }
  if (dto.ordenIds.length === 0 && !permisos.includes('compras:registrar-sin-orden')) {
    throw new ApiError(ERRORES.SIN_ORDEN_NO_PERMITIDA, { campo: 'ordenIds' });
  }

  // Las líneas de las órdenes quedan bloqueadas hasta el fin de la transacción
  const ordenes = await ordenesCompraService.paraRecibir(dto.ordenIds);
  dto.ordenIds.forEach((id, indice) => {
    const orden = ordenes.find((candidata) => candidata.orden.id === id);
    if (!orden || orden.orden.proveedor.id !== proveedor.id || !orden.recibe) {
      throw new ApiError(ERRORES.ORDEN_NO_DISPONIBLE, { campo: `ordenIds.${indice}` });
    }
  });

  const lineas = await resolverLineas(dto, proveedor, ordenes);
  dto.ordenIds.forEach((id, indice) => {
    if (!lineas.some((linea) => linea.lineaOrden?.orden.id === id)) {
      throw new ApiError(ERRORES.ORDEN_SIN_LINEAS, { campo: `ordenIds.${indice}` });
    }
  });

  const excesos = controlarItems(agruparItems(lineas), dto.ordenIds.length > 0);
  if (excesos.length > 0) {
    const campos = Object.fromEntries(excesos.map((exceso) => [exceso.campo, ERRORES.TOLERANCIA_SUPERADA.code]));
    if (!permisos.includes('compras:aprobar-tolerancia')) {
      throw new ApiError(ERRORES.TOLERANCIA_SUPERADA, { campos, excesos });
    }
    if (!dto.motivoAprobacion) {
      throw new ApiError(ERRORES.MOTIVO_APROBACION_REQUERIDO, { campo: 'motivoAprobacion', excesos });
    }
  }

  const usuario = em().getReference(Usuario, usuarioId);
  const aprobada = excesos.length > 0;
  const recepcion = em().create(RecepcionMercaderia, {
    numeroRemitoProveedor: dto.numeroRemito,
    fechaRecepcion: dto.fechaRecepcion,
    observacionesGenerales: dto.observaciones,
    remitoPdf: null,
    fechaAprobacion: aprobada ? new Date() : null,
    motivoAprobacion: aprobada ? dto.motivoAprobacion : null,
    proveedor,
    usuarioRecepcion: usuario,
    usuarioAprobacion: aprobada ? usuario : null,
  });
  for (const { orden } of ordenes) recepcion.ordenes.add(orden);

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

  /** Recepción con sus órdenes, sus líneas con su resolución y los movimientos de stock que generó. */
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
   * con las líneas de las órdenes bloqueadas, ingresa al stock las unidades conformes, suma lo recibido en las órdenes y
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
    const recepcionId = await em().transactional(async () => {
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
      return recepcion.id;
    }, TRANSACCION);
    return recepcionesService.obtener(recepcionId);
  },

  /**
   * Adjunta el archivo del remito, PDF o imagen validado por su contenido (decisiones de implementación,
   * RECEPCIÓN_MERCADERÍA). Una sola vez: no se reemplaza.
   */
  async adjuntarRemito(id: number, contenido: unknown): Promise<DetalleRecepcion> {
    const tipo = tipoDeRemito(contenido);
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
  async archivoRemito(id: number): Promise<ArchivoDeRemito> {
    const recepcion = await buscarOFallar(RecepcionMercaderia, id, { refresh: true });
    const archivo = recepcion.remitoPdf ? await archivosService.obtener(recepcion.remitoPdf) : null;
    if (!archivo) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
    const extension = EXTENSIONES[archivo.tipo as (typeof TIPOS_REMITO)[number]] ?? 'bin';
    const numero = recepcion.numeroRemitoProveedor.replace(/[^\w-]+/g, '-');
    return { contenido: archivo.contenido, tipo: archivo.tipo, nombre: `remito-${numero}.${extension}` };
  },
};
