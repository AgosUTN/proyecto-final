import {
  DeadlockException,
  IsolationLevel,
  LockMode,
  UniqueConstraintViolationException,
  type FilterQuery,
} from '@mikro-orm/mysql';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { em } from '../../shared/db/orm';
import { MONTO_MAXIMO, montoACentavos } from '../../shared/dinero';
import { diaEnArgentina, sumarDias } from '../../shared/fecha';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { escaparLike, paginar, paginarLista, type Pagina } from '../../shared/http/paginacion';
import { ComprobanteProveedor } from '../comprobantes-proveedor/comprobante-proveedor.entity';
import { ordenTieneFacturas } from '../comprobantes-proveedor/comprobantes-proveedor.cantidades';
import { imputacionService } from '../comprobantes-proveedor/comprobantes-proveedor.imputacion';
import { CondicionPago } from '../condiciones-pago/condicion-pago.entity';
import { datosFiscalesService } from '../datos-fiscales/datos-fiscales.service';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { TipoProducto } from '../productos/producto.entity';
import { costosVigentes } from '../productos/productos.precios';
import { Proveedor } from '../proveedores/proveedor.entity';
import { proveedoresService } from '../proveedores/proveedores.service';
import { RecepcionMercaderia } from '../recepciones/recepcion-mercaderia.entity';
import { ordenTieneRecepciones } from '../recepciones/recepciones.consumo';
import { Usuario } from '../usuarios/usuario.entity';
import { LineaOrdenCompra } from './linea-orden-compra.entity';
import { EstadoOrdenCompra, OrdenCompra } from './orden-compra.entity';
import {
  cantidadesDeLineas,
  cantidadesPendientesPorVariante,
  capacidadesDeLineas,
  ESTADOS_CON_PENDIENTE,
  type CantidadesLinea,
  type CapacidadLinea,
} from './ordenes-compra.cantidades';
import { ERRORES } from './ordenes-compra.errors';
import { siguienteNumeroDeOrden } from './ordenes-compra.numero';
import { generarPdf } from './ordenes-compra.pdf';
import {
  proveedoresConSugerencias,
  sugerenciasDeProveedor,
  type ProveedorConSugerencias,
  type SugerenciaReposicion,
} from './ordenes-compra.sugerencias';
import type {
  CierreConFaltanteDto,
  OrdenCompraAltaDto,
  OrdenCompraPaginaDto,
  OrdenPorRecibirPaginaDto,
  SugerenciaQueryDto,
  VarianteElegiblePaginaDto,
} from './ordenes-compra.schemas';

/** Orden con las cantidades derivadas de cada línea. */
export interface DetalleOrden {
  orden: OrdenCompra;
  cantidades: Map<LineaOrdenCompra, CantidadesLinea>;
  /** Remitos que recibieron alguna de sus líneas, en orden de registro. */
  recepciones: RecepcionMercaderia[];
  /** Facturas y notas de crédito de sus líneas, también las anuladas, en orden de registro. */
  comprobantes: ComprobanteProveedor[];
}

/** Orden con lo que admite cada línea según la tolerancia de cantidad, para registrar un remito o una factura. */
export interface OrdenParaRecibir {
  orden: OrdenCompra;
  capacidades: Map<LineaOrdenCompra, CapacidadLinea>;
}

/** Stock de la variante de un bien al elegirla para una orden. */
export interface StockVariante {
  /** Stock disponible de la variante (STOCK_DISPONIBLE). */
  disponible: number;
  /** Pedido a proveedores y todavía no recibido (RNS-MOV-07). */
  pendiente: number;
  /** Stock mínimo de su producto. */
  stockMinimo: number;
}

/** PDF de una orden, con el nombre con el que se descarga. */
export interface ArchivoDeOrden {
  contenido: Buffer;
  /** `oc-2026-0001.pdf`. */
  nombre: string;
}

/** Variante elegible con el costo vigente de su producto, en centavos; `null` si todavía no rige ninguno. */
export interface VarianteElegible {
  variante: ProductoVariante;
  costoVigente: number | null;
  /** `null` en un servicio, que no tiene stock. */
  stock: StockVariante | null;
}

const POBLAR_FILA = ['proveedor', 'lineas.variante.producto'] as const;
const POBLAR_DETALLE = ['proveedor', 'condicionPago', 'usuarioEmision', 'lineas.variante.producto'] as const;
const POBLAR_POR_FACTURAR = ['proveedor', 'condicionPago', 'lineas.variante.producto'] as const;
const POBLAR_ELEGIBLE = ['producto', 'stock'] as const;

/** Intentos del alta ante dos órdenes simultáneas que obtienen el mismo número. */
const INTENTOS_NUMERACION = 5;
const CENTAVOS_MAXIMOS = montoACentavos(MONTO_MAXIMO);

/**
 * Si el alta puede reintentarse: el índice único de `numero_orden` la rechazó porque otra alta tomó el mismo número, o
 * InnoDB la eligió como víctima de un bloqueo mutuo entre altas que esperaban ese número. En ambos casos la transacción
 * se revirtió entera.
 */
function esNumeroRepetido(error: unknown): boolean {
  if (error instanceof DeadlockException) return true;
  return error instanceof UniqueConstraintViolationException && error.message.includes('numero_orden');
}

/** Orden bloqueada hasta el fin de la transacción, para que dos cambios de estado no se pisen. */
function bloquear(id: number): Promise<OrdenCompra> {
  return em().findOneOrFail(OrdenCompra, { id }, { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true });
}

/**
 * Si la orden tiene recepciones o facturas no anuladas, que impiden cancelarla (decisiones de implementación,
 * ORDEN_COMPRA).
 */
async function tieneDocumentosVigentes(orden: OrdenCompra): Promise<boolean> {
  return (await ordenTieneRecepciones(orden.id)) || (await ordenTieneFacturas(orden.id));
}

/** Si la orden admite documentos nuevos: espera mercadería o facturas y alguna línea tiene cantidad por consumir. */
function admiteDocumentos({ orden, capacidades }: OrdenParaRecibir): boolean {
  return (
    ESTADOS_CON_PENDIENTE.includes(orden.estado) &&
    [...capacidades.values()].some((capacidad) => capacidad.porConsumir > 0)
  );
}

/** Si la orden puede recibir un remito: admite documentos y es de bienes, porque los servicios no se reciben. */
function puedeRecibir(orden: OrdenParaRecibir): boolean {
  return (
    admiteDocumentos(orden) && orden.orden.lineas.getItems()[0]?.variante.producto.tipo === TipoProducto.BIEN
  );
}

/**
 * Órdenes de un proveedor que cumplen la condición, con lo que admite cada línea. Búsqueda por número (`q`). Lo que
 * queda por consumir sale de las cantidades derivadas, que la base no calcula: se filtra antes de paginar.
 */
async function paginarPorConsumir(
  query: OrdenPorRecibirPaginaDto,
  cumple: (orden: OrdenParaRecibir) => boolean,
): Promise<Pagina<OrdenParaRecibir>> {
  const condiciones: FilterQuery<OrdenCompra>[] = [
    { proveedor: query.proveedorId, estado: { $in: [...ESTADOS_CON_PENDIENTE] } },
  ];
  if (query.q) condiciones.push({ numeroOrden: { $like: `%${escaparLike(query.q)}%` } });
  const candidatas = await em().find(OrdenCompra, { $and: condiciones } as FilterQuery<OrdenCompra>, {
    populate: [...POBLAR_POR_FACTURAR],
    orderBy: { id: query.direccion },
    refresh: true,
  });
  return paginarLista((await conCapacidades(candidatas)).filter(cumple), query);
}

/** Órdenes con sus líneas y lo que admite cada una. */
async function conCapacidades(ordenes: OrdenCompra[]): Promise<OrdenParaRecibir[]> {
  const capacidades = await capacidadesDeLineas(ordenes.flatMap((orden) => orden.lineas.getItems()));
  return ordenes.map((orden) => ({
    orden,
    capacidades: new Map(orden.lineas.getItems().map((linea) => [linea, capacidades.get(linea)!])),
  }));
}

/**
 * Stock de una variante elegible: el disponible, lo pendiente de recibir y el mínimo de su producto. Requiere `producto`
 * y `stock` cargados; `pendientes` es el resultado de `cantidadesPendientesPorVariante`. Un servicio no tiene stock.
 */
function stockDe(variante: ProductoVariante, pendientes: Map<number, number>): StockVariante | null {
  if (variante.producto.tipo !== TipoProducto.BIEN) return null;
  return {
    disponible: variante.stock?.cantidadDisponible ?? 0,
    pendiente: pendientes.get(variante.id) ?? 0,
    stockMinimo: variante.producto.stockMinimo,
  };
}

/** Si lo disponible más lo pendiente de recibir no alcanza el stock mínimo del producto. */
function bajoMinimo(stock: StockVariante | null): boolean {
  return stock !== null && stock.disponible + stock.pendiente < stock.stockMinimo;
}

/**
 * Ids de las variantes de bienes que cumplen las condiciones y están bajo el stock mínimo. Lo pendiente sale de las
 * órdenes, que la base no suma por variante: se consultan las candidatas, sus pendientes en una sola consulta, y se
 * filtran antes de paginar.
 */
async function idsBajoMinimo(condiciones: FilterQuery<ProductoVariante>[]): Promise<number[]> {
  const candidatas = await em().find(
    ProductoVariante,
    { $and: [...condiciones, { producto: { tipo: TipoProducto.BIEN } }] } as FilterQuery<ProductoVariante>,
    { populate: [...POBLAR_ELEGIBLE] },
  );
  const pendientes = await cantidadesPendientesPorVariante(candidatas.map((variante) => variante.id));
  return candidatas.filter((variante) => bajoMinimo(stockDe(variante, pendientes))).map((variante) => variante.id);
}

interface LineaResuelta {
  variante: ProductoVariante;
  cantidadSolicitada: number;
  precioUnitario: number;
  subtotal: number;
}

/**
 * Resuelve las líneas del alta (decisiones de implementación, ORDEN_COMPRA): cada variante una sola vez, activa, de un
 * producto activo que tenga al proveedor entre los suyos (RNS-OC-10) y del mismo tipo que las demás líneas. Cada error
 * apunta a la variante de su línea.
 */
async function resolverLineas(lineas: OrdenCompraAltaDto['lineas'], proveedor: Proveedor): Promise<LineaResuelta[]> {
  const campo = (indice: number) => `lineas.${indice}.varianteId`;

  const vistas = new Set<number>();
  lineas.forEach((linea, indice) => {
    if (vistas.has(linea.varianteId)) throw new ApiError(ERRORES.VARIANTE_REPETIDA, { campo: campo(indice) });
    vistas.add(linea.varianteId);
  });

  const encontradas = await em().find(
    ProductoVariante,
    { id: { $in: [...vistas] } },
    { populate: ['producto', 'producto.proveedores'] },
  );
  const variantes = new Map(encontradas.map((variante) => [variante.id, variante]));

  const resueltas = lineas.map((linea, indice): LineaResuelta => {
    const variante = variantes.get(linea.varianteId);
    if (!variante?.activo || !variante.producto.activo) {
      throw new ApiError(ERRORES.VARIANTE_NO_DISPONIBLE, { campo: campo(indice) });
    }
    if (!variante.producto.proveedores.getItems().some((p) => p.id === proveedor.id)) {
      throw new ApiError(ERRORES.VARIANTE_DE_OTRO_PROVEEDOR, { campo: campo(indice) });
    }
    const precioUnitario = montoACentavos(linea.precioUnitario);
    return {
      variante,
      cantidadSolicitada: linea.cantidadSolicitada,
      precioUnitario,
      subtotal: linea.cantidadSolicitada * precioUnitario,
    };
  });

  // Una orden es de bienes o de servicios: rige el tipo de la primera línea
  const tipo = resueltas[0]!.variante.producto.tipo;
  const distinta = resueltas.findIndex((linea) => linea.variante.producto.tipo !== tipo);
  if (distinta >= 0) throw new ApiError(ERRORES.TIPOS_MEZCLADOS, { campo: campo(distinta) });

  return resueltas;
}

/** Órdenes de compra a proveedores (CUU5.2): alta, consulta, cancelación y cierre con faltante. */
export const ordenesCompraService = {
  listar(query: OrdenCompraPaginaDto) {
    const condiciones: FilterQuery<OrdenCompra>[] = [];
    if (query.estado) condiciones.push({ estado: query.estado });
    if (query.proveedorId !== undefined) condiciones.push({ proveedor: query.proveedorId });
    if (query.desde) condiciones.push({ fechaEmision: { $gte: query.desde } });
    if (query.hasta) condiciones.push({ fechaEmision: { $lte: query.hasta } });
    if (query.q) {
      const patron = `%${escaparLike(query.q)}%`;
      const digitos = query.q.replace(/\D/g, '');
      condiciones.push({
        $or: [
          { numeroOrden: { $like: patron } },
          { proveedor: { razonSocial: { $like: patron } } },
          // El CUIT se guarda sin guiones: se busca por sus dígitos
          ...(digitos.length > 0 ? [{ proveedor: { cuit: { $like: `%${digitos}%` } } }] : []),
        ],
      });
    }
    return paginar(em(), OrdenCompra, query, {
      where: { $and: condiciones } as FilterQuery<OrdenCompra>,
      populate: [...POBLAR_FILA],
      ordenes: {
        // El número es correlativo dentro del año: el id sigue el mismo orden
        fecha: (direccion) => ({ fechaEmision: direccion }),
        numero: (direccion) => ({ id: direccion }),
        proveedor: (direccion) => ({ proveedor: { razonSocial: direccion } }),
        total: (direccion) => ({ montoTotal: direccion }),
      },
    });
  },

  /** Orden con sus líneas y sus cantidades. `refresh`: los cambios de estado la modifican en su transacción. */
  async obtener(id: number): Promise<DetalleOrden> {
    const orden = await buscarOFallar(OrdenCompra, id, { populate: [...POBLAR_DETALLE], refresh: true });
    return {
      orden,
      cantidades: await cantidadesDeLineas(orden.lineas.getItems()),
      recepciones: await em().find(
        RecepcionMercaderia,
        { lineas: { lineaOrden: { orden: id } } },
        { orderBy: { id: 'asc' }, refresh: true },
      ),
      comprobantes: await em().find(
        ComprobanteProveedor,
        { lineas: { lineaOrden: { orden: id } } },
        { orderBy: { id: 'asc' }, refresh: true },
      ),
    };
  },

  /**
   * Guarda una orden de compra (CUU5.2; decisiones de implementación, ORDEN_COMPRA): queda emitida, en estado ENVIADA,
   * con su número, sus fechas y las copias de la condición de pago y de la tasa de mora del proveedor. Si otra alta
   * simultánea tomó el mismo número, el índice único rechaza esta y se reintenta en una transacción nueva.
   */
  async crear(dto: OrdenCompraAltaDto): Promise<DetalleOrden> {
    for (let intento = 1; ; intento++) {
      try {
        const id = await em().transactional(() => registrar(dto));
        return ordenesCompraService.obtener(id);
      } catch (error) {
        if (!esNumeroRepetido(error) || intento === INTENTOS_NUMERACION) throw error;
      }
    }
  },

  /**
   * Cancela una orden ENVIADA sin recepciones ni facturas no anuladas (reemplaza RNS-OC-08 en la condición para
   * cancelar). Una orden guardada no se elimina.
   */
  async cancelar(id: number): Promise<DetalleOrden> {
    await em().transactional(async () => {
      const orden = await bloquear(id);
      if (orden.estado !== EstadoOrdenCompra.ENVIADA) throw new ApiError(ERRORES.NO_CANCELABLE);
      if (await tieneDocumentosVigentes(orden)) throw new ApiError(ERRORES.CON_DOCUMENTOS);
      orden.estado = EstadoOrdenCompra.CANCELADA;
    });
    return ordenesCompraService.obtener(id);
  },

  /**
   * Cierra con faltante una orden PARCIALMENTE_RECIBIDA (RNS-OC-07): pasa a COMPLETADA_CON_FALTANTE con su motivo y su
   * fecha, deja de admitir remitos y facturas, y lo no recibido deja de contar como pendiente. Una factura que esperaba
   * esa mercadería queda OBSERVADA.
   */
  async cerrarConFaltante(id: number, dto: CierreConFaltanteDto): Promise<DetalleOrden> {
    const { proveedor } = await buscarOFallar(OrdenCompra, id);
    await em().transactional(
      async () => {
        // El proveedor, antes que la orden: el cierre recalcula la imputación de sus facturas
        await proveedoresService.bloquear(proveedor.id);
        const orden = await bloquear(id);
        if (orden.estado !== EstadoOrdenCompra.PARCIALMENTE_RECIBIDA) throw new ApiError(ERRORES.NO_CERRABLE);
        orden.estado = EstadoOrdenCompra.COMPLETADA_CON_FALTANTE;
        orden.motivoCierre = dto.motivo;
        orden.fechaCierre = new Date();
        await imputacionService.recalcularOrden(id);
      },
      { isolationLevel: IsolationLevel.READ_COMMITTED },
    );
    return ordenesCompraService.obtener(id);
  },

  /**
   * Variantes que pueden agregarse a una orden del proveedor (decisiones de implementación, ORDEN_COMPRA): activas, de
   * productos activos que lo tienen entre sus proveedores (RNS-OC-10) y, si se indica, del tipo de las demás líneas.
   * Cada una con el costo vigente de su producto, que precarga el precio de la línea, y, si es de un bien, con su stock
   * disponible, lo pendiente de recibir y el mínimo de su producto. `soloBajoMinimo` deja las variantes de bienes cuyo
   * disponible más lo pendiente es menor que ese mínimo.
   */
  async variantesElegibles(query: VarianteElegiblePaginaDto) {
    const condiciones: FilterQuery<ProductoVariante>[] = [
      { activo: true, producto: { activo: true, proveedores: query.proveedorId } },
    ];
    if (query.tipo) condiciones.push({ producto: { tipo: query.tipo } });
    if (query.q) {
      const patron = `%${escaparLike(query.q)}%`;
      condiciones.push({
        $or: [
          { codigoSku: { $like: patron } },
          { producto: { nombre: { $like: patron } } },
          { producto: { codigoInterno: { $like: patron } } },
        ],
      });
    }
    if (query.soloBajoMinimo) {
      const ids = await idsBajoMinimo(condiciones);
      if (ids.length === 0) return { datos: [], total: 0, pagina: query.pagina, tamanio: query.tamanio };
      condiciones.push({ id: { $in: ids } });
    }
    const pagina = await paginar(em(), ProductoVariante, query, {
      where: { $and: condiciones } as FilterQuery<ProductoVariante>,
      populate: [...POBLAR_ELEGIBLE],
      ordenes: {
        producto: (direccion) => ({ producto: { nombre: direccion }, codigoSku: direccion }),
        sku: (direccion) => ({ codigoSku: direccion }),
      },
    });
    const costos = await costosVigentes([...new Set(pagina.datos.map((variante) => variante.producto.id))]);
    const pendientes = await cantidadesPendientesPorVariante(pagina.datos.map((variante) => variante.id));
    return {
      ...pagina,
      datos: pagina.datos.map(
        (variante): VarianteElegible => ({
          variante,
          costoVigente: costos.get(variante.producto.id) ?? null,
          stock: stockDe(variante, pendientes),
        }),
      ),
    };
  },

  /**
   * PDF de la orden para descargar (decisiones de implementación, ORDEN_COMPRA). Se genera en cada pedido y no se
   * guarda, porque refleja el estado de la orden: la cancelada y la cerrada con faltante lo informan. La cabecera lleva
   * los datos fiscales del negocio, que tienen que tener el CUIT y la razón social.
   */
  async archivo(id: number): Promise<ArchivoDeOrden> {
    const orden = await buscarOFallar(OrdenCompra, id, { populate: [...POBLAR_DETALLE], refresh: true });
    const fiscales = await datosFiscalesService.obtenerCompletos();
    const contenido = await generarPdf(orden, {
      razonSocial: fiscales.razonSocial,
      cuit: fiscales.cuit,
      condicionIva: fiscales.condicionIva,
    });
    return { contenido, nombre: `${orden.numeroOrden.toLowerCase()}.pdf` };
  },

  /**
   * Sugerencia de reposición por reglas para un proveedor (CUU5.1; decisiones de implementación, ORDEN_COMPRA): las
   * variantes de bienes bajo el stock mínimo, contando lo pendiente de recibir, con la cantidad que cubre 30 días de venta
   * más el plazo de entrega del proveedor. No se guarda: precarga el formulario de una orden nueva. Un proveedor inactivo
   * no tiene sugerencias (RNS-OC-09).
   */
  async sugerencias(query: SugerenciaQueryDto): Promise<SugerenciaReposicion[]> {
    return sugerenciasDeProveedor(await buscarOFallar(Proveedor, query.proveedorId));
  },

  /** Proveedores activos con al menos una variante sugerida, para elegir por dónde empezar. */
  proveedoresConSugerencias(): Promise<ProveedorConSugerencias[]> {
    return proveedoresConSugerencias();
  },

  /**
   * Órdenes del proveedor que pueden recibir un remito (decisiones de implementación, RECEPCIÓN_MERCADERÍA): de bienes,
   * ENVIADA o PARCIALMENTE_RECIBIDA y con alguna línea con cantidad por consumir.
   */
  ordenesPorRecibir(query: OrdenPorRecibirPaginaDto): Promise<Pagina<OrdenParaRecibir>> {
    return paginarPorConsumir(query, puedeRecibir);
  },

  /**
   * Órdenes del proveedor que admiten una factura (decisiones de implementación, COMPROBANTE_PROVEEDOR): de bienes por
   * consumir, cuando la factura llega antes que el remito, o de servicios por facturar.
   */
  ordenesPorFacturar(query: OrdenPorRecibirPaginaDto): Promise<Pagina<OrdenParaRecibir>> {
    return paginarPorConsumir(query, admiteDocumentos);
  },

  /**
   * Órdenes que se asocian con una recepción o con una factura, bloqueadas con sus líneas hasta el fin de la transacción
   * para que dos documentos simultáneos no consuman la misma cantidad, ni se cancele o se cierre una orden que los está
   * recibiendo (decisiones de implementación, RECEPCIÓN_MERCADERÍA y COMPROBANTE_PROVEEDOR). Las bloquea en orden de id,
   * para que dos operaciones no se esperen entre sí. Devuelve solo las que existen; `recibe` indica si cada una puede
   * recibir un remito y `admite`, si puede asociarse con una factura. Debe llamarse dentro de una transacción READ
   * COMMITTED: con el nivel por defecto de MySQL, lo consumido por otro documento mientras se esperaba el bloqueo no se
   * vería.
   */
  async paraRecibir(
    ordenIds: readonly number[],
  ): Promise<(OrdenParaRecibir & { recibe: boolean; admite: boolean })[]> {
    if (ordenIds.length === 0) return [];
    await em().find(
      OrdenCompra,
      { id: { $in: [...ordenIds] } },
      { lockMode: LockMode.PESSIMISTIC_WRITE, orderBy: { id: 'asc' } },
    );
    await em().find(
      LineaOrdenCompra,
      { orden: { $in: [...ordenIds] } },
      { lockMode: LockMode.PESSIMISTIC_WRITE, orderBy: { id: 'asc' } },
    );
    const ordenes = await em().find(
      OrdenCompra,
      { id: { $in: [...ordenIds] } },
      { populate: [...POBLAR_POR_FACTURAR], orderBy: { id: 'asc' }, refresh: true },
    );
    return (await conCapacidades(ordenes)).map((orden) => ({
      ...orden,
      recibe: puedeRecibir(orden),
      admite: admiteDocumentos(orden),
    }));
  },

  /**
   * Actualiza el estado de una orden de servicios según lo facturado (decisiones de implementación, ORDEN_COMPRA):
   * ENVIADA si no queda nada facturado, PARCIALMENTE_RECIBIDA si se facturó una parte y COMPLETADA si se facturó todo. La
   * llaman el registro y la anulación de una factura, con la orden bloqueada y la factura ya guardada. Una orden de
   * bienes cambia con las recepciones, y una cancelada o cerrada con faltante conserva su estado.
   */
  async actualizarServicios(id: number): Promise<void> {
    const orden = await em().findOneOrFail(
      OrdenCompra,
      { id },
      { populate: [...POBLAR_FILA], refresh: true },
    );
    const lineas = orden.lineas.getItems();
    if (lineas[0]?.variante.producto.tipo !== TipoProducto.SERVICIO) return;
    if (![...ESTADOS_CON_PENDIENTE, EstadoOrdenCompra.COMPLETADA].includes(orden.estado)) return;
    const cantidades = [...(await cantidadesDeLineas(lineas)).values()];
    orden.estado = cantidades.every(({ facturada, solicitada }) => facturada >= solicitada)
      ? EstadoOrdenCompra.COMPLETADA
      : cantidades.some(({ facturada }) => facturada > 0)
        ? EstadoOrdenCompra.PARCIALMENTE_RECIBIDA
        : EstadoOrdenCompra.ENVIADA;
  },

  /**
   * Registra en las órdenes las unidades conformes o aceptadas de una recepción (decisiones de implementación,
   * ORDEN_COMPRA): suma `cantidad_recibida_total` en cada línea y deja cada orden COMPLETADA si todas sus líneas
   * alcanzan la cantidad solicitada, o PARCIALMENTE_RECIBIDA si no. Una orden que ya no espera mercadería conserva su
   * estado. Las órdenes llegan de `paraRecibir`, con sus líneas bloqueadas.
   */
  registrarRecepcion(ordenes: readonly OrdenCompra[], recibidas: ReadonlyMap<number, number>): void {
    for (const orden of ordenes) {
      for (const linea of orden.lineas.getItems()) linea.cantidadRecibidaTotal += recibidas.get(linea.id) ?? 0;
      if (!ESTADOS_CON_PENDIENTE.includes(orden.estado)) continue;
      const completa = orden.lineas.getItems().every((linea) => linea.cantidadRecibidaTotal >= linea.cantidadSolicitada);
      orden.estado = completa ? EstadoOrdenCompra.COMPLETADA : EstadoOrdenCompra.PARCIALMENTE_RECIBIDA;
    }
  },

  /**
   * Cantidad pendiente de recibir de cada variante de bien (RNS-MOV-07). La usa el stock en su listado y su detalle;
   * las variantes sin nada pendiente no figuran.
   */
  cantidadesPendientes(varianteIds: number[]): Promise<Map<number, number>> {
    return cantidadesPendientesPorVariante(varianteIds);
  },
};

/**
 * Un intento del alta, dentro de su transacción. Devuelve el id de la orden guardada. La emite el usuario de la sesión,
 * que queda registrado en la orden.
 */
async function registrar(dto: OrdenCompraAltaDto): Promise<number> {
  const usuarioId = contextoSesion.usuarioId();
  if (usuarioId === null) throw new Error('La emisión de una orden de compra requiere una sesión.');

  // RNS-OC-09: un proveedor inactivo no recibe nuevas órdenes de compra
  const proveedor = await em().findOne(Proveedor, { id: dto.proveedorId });
  if (!proveedor?.activo) throw new ApiError(ERRORES.PROVEEDOR_NO_DISPONIBLE, { campo: 'proveedorId' });
  const condicion = await em().findOne(CondicionPago, { id: dto.condicionPagoId });
  if (!condicion?.activo) throw new ApiError(ERRORES.CONDICION_NO_DISPONIBLE, { campo: 'condicionPagoId' });

  const lineas = await resolverLineas(dto.lineas, proveedor);
  const montoTotal = lineas.reduce((total, linea) => total + linea.subtotal, 0);
  if (montoTotal > CENTAVOS_MAXIMOS) throw new ApiError(ERRORES.MONTO_EXCEDIDO, { campo: 'lineas' });
  // RNS-OC-09: el monto total no es menor que el monto mínimo de compra del proveedor
  if (montoTotal < proveedor.montoMinimoCompra) throw new ApiError(ERRORES.MONTO_MINIMO, { campo: 'lineas' });

  const fechaEmision = diaEnArgentina();
  const orden = em().create(OrdenCompra, {
    numeroOrden: await siguienteNumeroDeOrden(Number(fechaEmision.slice(0, 4))),
    fechaEmision,
    fechaEntregaEstimada: sumarDias(fechaEmision, proveedor.plazoEntregaDias),
    estado: EstadoOrdenCompra.ENVIADA,
    montoTotal,
    observaciones: dto.observaciones,
    // Copias: la orden conserva estos valores aunque después cambien la condición o el proveedor
    cantidadCuotas: condicion.cantidadCuotas,
    diasPrimeraCuota: condicion.diasPrimeraCuota,
    diasEntreCuotas: condicion.diasEntreCuotas,
    tasaInteresMoraAnual: proveedor.tasaInteresMoraAnual,
    motivoCierre: null,
    fechaCierre: null,
    proveedor,
    condicionPago: condicion,
    usuarioEmision: em().getReference(Usuario, usuarioId),
  });
  for (const linea of lineas) em().create(LineaOrdenCompra, { orden, ...linea });
  await em().flush();
  return orden.id;
}
