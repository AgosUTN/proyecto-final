import { IsolationLevel, LockMode, type FilterQuery } from '@mikro-orm/mysql';
import type { Permiso } from '../../shared/auth/permisos';
import { CondicionIva } from '../../shared/condicion-iva';
import { em } from '../../shared/db/orm';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { escaparLike, paginar, paginarLista, type Pagina } from '../../shared/http/paginacion';
import { archivosService } from '../archivos/archivos.service';
import { extensionDeDocumento, tipoDeDocumento, type DocumentoAdjunto } from '../archivos/documentos';
import type { CondicionPago } from '../condiciones-pago/condicion-pago.entity';
import { datosFiscalesService } from '../datos-fiscales/datos-fiscales.service';
import type { LineaOrdenCompra } from '../ordenes-compra/linea-orden-compra.entity';
import type { CapacidadLinea } from '../ordenes-compra/ordenes-compra.cantidades';
import { ordenesCompraService } from '../ordenes-compra/ordenes-compra.service';
import { OrdenCompra } from '../ordenes-compra/orden-compra.entity';
import type { ProductoVariante } from '../productos/producto-variante.entity';
import { toleranciasEfectivas, type ToleranciasBase } from '../productos/productos.tolerancias';
import { CondicionTributaria, Proveedor } from '../proveedores/proveedor.entity';
import type { RecepcionMercaderia } from '../recepciones/recepcion-mercaderia.entity';
import { maximoConTolerancia } from '../tolerancias-compra/tolerancias-compra.aprobacion';
import { toleranciasCompraService } from '../tolerancias-compra/tolerancias-compra.service';
import {
  ComprobanteProveedor,
  EstadoComprobanteProveedor,
  type ImpedimentoAnulacion,
  LetraComprobanteProveedor,
  TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';
import { anularComprobante, impedimentoDeAnulacion } from './comprobantes-proveedor.anulacion';
import { remitosPorFacturar } from './comprobantes-proveedor.asociaciones';
import { denominacionDe } from './comprobantes-proveedor.denominacion';
import { ERRORES } from './comprobantes-proveedor.errors';
import { registrarFactura } from './comprobantes-proveedor.factura';
import {
  acreditaciones,
  coberturaDe,
  CoberturaLineaFactura,
  esDeServicio,
  gruposDe,
} from './comprobantes-proveedor.grupos';
import { incidenciasPorAcreditar, type IncidenciaPorAcreditar } from './comprobantes-proveedor.incidencias';
import { importeAcreditable, registrarNota } from './comprobantes-proveedor.nota';
import type {
  ComprobanteProveedorPaginaDto,
  FacturaAltaDto,
  NotaCreditoAltaDto,
  PorFacturarPaginaDto,
} from './comprobantes-proveedor.schemas';
import type { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

/** Cómo se imputa una línea de factura contra los remitos de su grupo. */
export interface ImputacionDeLinea {
  facturado: number;
  /** Nulo en un servicio, que no tiene remito. */
  remitos: number | null;
  cobertura: CoberturaLineaFactura;
}

/** Comprobante con lo que se calcula de sus documentos asociados. Importes en centavos. */
export interface DetalleComprobante {
  comprobante: ComprobanteProveedor;
  notas: ComprobanteProveedor[];
  acreditable: number;
  /** Unidades con notas de crédito vigentes, por línea de factura. */
  acreditadas: Map<number, number>;
  /** Por línea; vacío en una nota de crédito y en una factura anulada. */
  imputaciones: Map<number, ImputacionDeLinea>;
  incidencias: IncidenciaPorAcreditar[];
  /** Por qué no puede anularse; nulo si puede o si ya está anulado. */
  impedimento: ImpedimentoAnulacion | null;
}

/** Línea que precarga una factura. Importes en centavos. */
export interface LineaPorFacturar {
  variante: ProductoVariante;
  lineaOrden: LineaOrdenCompra | null;
  pendiente: number;
  maximo: number | null;
  precioMaximo: number | null;
}

export interface OrdenPorFacturar {
  orden: OrdenCompra;
  lineas: LineaPorFacturar[];
}

export interface RemitoConLineas {
  recepcion: RecepcionMercaderia;
  /** Con su condición de pago cargada. */
  ordenes: OrdenCompra[];
  lineas: LineaPorFacturar[];
}

export interface PropuestaDeFactura {
  letra: LetraComprobanteProveedor;
  toleranciaTotal: number;
  tasaInteresMoraAnual: number;
  condicionPago: CondicionPago | null;
}

const POBLAR_FILA = ['proveedor', 'lineas.lineaOrden.orden'] as const;
const POBLAR_DETALLE = [
  'proveedor',
  'orden',
  'condicionPago',
  'facturaOriginal',
  'recepciones',
  'usuarioRegistro',
  'usuarioAprobacion',
  'lineas.variante.producto',
  'lineas.lineaOrden.orden',
  'lineas.lineaRecepcion.recepcion',
] as const;

/**
 * Cada lectura ve lo último confirmado: un documento que esperó el bloqueo del proveedor o de una orden tiene que
 * calcular con lo que registró el que se adelantó.
 */
const TRANSACCION = { isolationLevel: IsolationLevel.READ_COMMITTED };

/** Denominación o número de un comprobante, como se escribe al buscarlo: «FA-A 0001-00001234», «1-1234» o «1234». */
const NUMERO_BUSCADO = /^(?:(?:FA|NC)-([ABC])\s+)?(?:(\d{1,5})-)?(\d{1,8})$/i;

/** Condiciones de la búsqueda libre: razón social del proveedor o número del comprobante. */
function condicionDeBusqueda(q: string): FilterQuery<ComprobanteProveedor> {
  const partes = NUMERO_BUSCADO.exec(q);
  const porNumero = partes && {
    numero: Number(partes[3]),
    ...(partes[2] ? { puntoVenta: Number(partes[2]) } : {}),
    ...(partes[1] ? { letra: partes[1].toUpperCase() as LetraComprobanteProveedor } : {}),
  };
  return {
    $or: [{ proveedor: { razonSocial: { $like: `%${escaparLike(q)}%` } } }, ...(porNumero ? [porNumero] : [])],
  } as FilterQuery<ComprobanteProveedor>;
}

/** Imputación de cada línea de una factura no anulada, con el mismo cálculo que decide su estado. */
async function imputacionesDe(factura: ComprobanteProveedor): Promise<Map<number, ImputacionDeLinea>> {
  const [grupo] = await gruposDe({ facturas: [factura.id] });
  const imputada = factura.estado === EstadoComprobanteProveedor.IMPUTADO;
  return new Map(
    factura.lineas.getItems().map((linea): [number, ImputacionDeLinea] => {
      const facturado = linea.cantidad - (grupo?.acreditadas.get(linea.id) ?? 0);
      if (esDeServicio(linea)) return [linea.id, { facturado, remitos: null, cobertura: CoberturaLineaFactura.CUBIERTA }];
      const propia = grupo?.reparto.lineas.get(linea.id) ?? {
        remito: 0,
        sinRemito: facturado,
        sinFactura: 0,
        esperaFactura: false,
      };
      // Una factura imputada no cambia: lo que declaran de más los remitos espera otra factura
      return imputada
        ? [linea.id, { facturado, remitos: propia.remito - propia.sinFactura, cobertura: CoberturaLineaFactura.CUBIERTA }]
        : [linea.id, { facturado, remitos: propia.remito, cobertura: coberturaDe(factura, linea, propia) }];
    }),
  );
}

/** Línea que precarga una factura, con el precio máximo que admite la tolerancia. Requiere el producto cargado. */
function porFacturar(
  variante: ProductoVariante,
  lineaOrden: LineaOrdenCompra | null,
  cantidades: Pick<LineaPorFacturar, 'pendiente' | 'maximo'>,
  base: ToleranciasBase,
): LineaPorFacturar {
  const precioMaximo = lineaOrden
    ? maximoConTolerancia(lineaOrden.precioUnitario, toleranciasEfectivas(variante.producto, base).precio)
    : null;
  return { variante, lineaOrden, ...cantidades, precioMaximo };
}

/** Facturas y notas de crédito de los proveedores (CUU6.1): registro, consulta y archivo. */
export const comprobantesProveedorService = {
  listar(query: ComprobanteProveedorPaginaDto) {
    const condiciones: FilterQuery<ComprobanteProveedor>[] = [];
    if (query.proveedorId !== undefined) condiciones.push({ proveedor: query.proveedorId });
    if (query.tipo) condiciones.push({ tipo: query.tipo });
    if (query.estado) condiciones.push({ estado: query.estado });
    if (query.soloVigentes) condiciones.push({ estado: { $ne: EstadoComprobanteProveedor.ANULADO } });
    if (query.desde) condiciones.push({ fechaEmision: { $gte: query.desde } });
    if (query.hasta) condiciones.push({ fechaEmision: { $lte: query.hasta } });
    if (query.q) condiciones.push(condicionDeBusqueda(query.q));
    return paginar(em(), ComprobanteProveedor, query, {
      where: { $and: condiciones } as FilterQuery<ComprobanteProveedor>,
      populate: [...POBLAR_FILA],
      ordenes: {
        fecha: (direccion) => ({ fechaEmision: direccion }),
        proveedor: (direccion) => ({ proveedor: { razonSocial: direccion } }),
        total: (direccion) => ({ importeTotal: direccion }),
      },
    });
  },

  /** Comprobante con sus líneas, sus documentos asociados y, en una factura no anulada, su imputación por línea. */
  async obtener(id: number): Promise<DetalleComprobante> {
    const comprobante = (await buscarOFallar(ComprobanteProveedor, id, {
      populate: [...POBLAR_DETALLE],
      refresh: true,
    })) as ComprobanteProveedor;
    const notas = await em().find(
      ComprobanteProveedor,
      { facturaOriginal: id },
      { orderBy: { id: 'asc' }, refresh: true },
    );
    const anulado = comprobante.estado === EstadoComprobanteProveedor.ANULADO;
    const base = {
      comprobante,
      notas,
      acreditable: 0,
      acreditadas: new Map<number, number>(),
      impedimento: anulado ? null : await impedimentoDeAnulacion(comprobante),
    };
    if (anulado || comprobante.tipo !== TipoComprobanteProveedor.FACTURA) return { ...base, imputaciones: new Map(), incidencias: [] };
    return {
      ...base,
      acreditable: await importeAcreditable(comprobante),
      acreditadas: new Map([...(await acreditaciones([comprobante]))].map(([lineaId, { total }]) => [lineaId, total])),
      imputaciones: await imputacionesDe(comprobante),
      incidencias: await incidenciasPorAcreditar(comprobante),
    };
  },

  /**
   * Registra una factura (CUU6.1; decisiones de implementación, COMPROBANTE_PROVEEDOR): contra la orden que consume, si
   * llegó antes que el remito o es de servicios, contra los remitos que llegaron antes o, con
   * `compras:registrar-sin-orden`, sin orden. Una tolerancia superada exige `compras:aprobar-tolerancia` y un motivo.
   */
  async crearFactura(dto: FacturaAltaDto, permisos: readonly Permiso[]): Promise<DetalleComprobante> {
    const id = await em().transactional(() => registrarFactura(dto, permisos), TRANSACCION);
    return comprobantesProveedorService.obtener(id);
  },

  /** Registra una nota de crédito que referencia una factura no anulada. */
  async crearNota(dto: NotaCreditoAltaDto): Promise<DetalleComprobante> {
    const id = await em().transactional(() => registrarNota(dto), TRANSACCION);
    return comprobantesProveedorService.obtener(id);
  },

  /**
   * Anula un comprobante que no tiene ningún impedimento (`impedimentoDeAnulacion`). Una factura libera lo que consumió de
   * su orden; en ambos casos se recalcula la imputación del grupo.
   */
  async anular(id: number): Promise<DetalleComprobante> {
    await em().transactional(() => anularComprobante(id), TRANSACCION);
    return comprobantesProveedorService.obtener(id);
  },

  /**
   * Órdenes del proveedor que admiten una factura: de bienes por consumir o de servicios por facturar. Cada una con sus
   * líneas pendientes y los máximos que admiten sus tolerancias.
   */
  async ordenesPorFacturar(query: PorFacturarPaginaDto): Promise<Pagina<OrdenPorFacturar>> {
    const base = await toleranciasCompraService.obtener();
    const pagina = await ordenesCompraService.ordenesPorFacturar(query);
    return {
      ...pagina,
      datos: pagina.datos.map(({ orden, capacidades }) => ({
        orden,
        lineas: [...capacidades].map(([linea, capacidad]: [LineaOrdenCompra, CapacidadLinea]) =>
          porFacturar(
            linea.variante,
            linea,
            { pendiente: capacidad.pendienteDeConsumir, maximo: capacidad.porConsumir },
            base,
          ),
        ),
      })),
    };
  },

  /** Remitos del proveedor con mercadería sin factura, con sus ítems y las órdenes de cada uno. Búsqueda por número. */
  async remitosPorFacturar(query: PorFacturarPaginaDto): Promise<Pagina<RemitoConLineas>> {
    const base = await toleranciasCompraService.obtener();
    const texto = query.q?.toLowerCase() ?? '';
    const candidatos = (await remitosPorFacturar(query.proveedorId)).filter(({ recepcion }) =>
      recepcion.numeroRemitoProveedor.toLowerCase().includes(texto),
    );
    if (query.direccion === 'desc') candidatos.reverse();
    const pagina = paginarLista(candidatos, query);
    const datos = pagina.datos.map(({ recepcion, items }): RemitoConLineas => {
      const guardadas = recepcion.lineas.getItems();
      const lineas = items.map(({ item, sinFactura }) => {
        const linea = guardadas.find(
          (l) => (l.lineaOrden?.id ?? null) === item.lineaOrdenId && l.variante.id === item.varianteId,
        )!;
        return porFacturar(linea.variante, linea.lineaOrden ?? null, { pendiente: sinFactura, maximo: null }, base);
      });
      const ordenes = [...new Set(lineas.flatMap(({ lineaOrden }) => (lineaOrden ? [lineaOrden.orden] : [])))];
      return { recepcion, lineas, ordenes: ordenes.sort((a, b) => a.id - b.id) };
    });
    await em().populate(
      datos.flatMap((remito) => remito.ordenes),
      ['condicionPago'],
    );
    return { ...pagina, datos };
  },

  /**
   * Lo que propone el formulario de una factura según el proveedor. Letra: C si es monotributista o exento; si es IVA, A
   * cuando el negocio es responsable inscripto y B en los demás casos.
   */
  async propuesta(proveedorId: number): Promise<PropuestaDeFactura> {
    const proveedor = await buscarOFallar(Proveedor, proveedorId, { populate: ['condicionPagoHabitual'] });
    const { condicionIva } = await datosFiscalesService.obtener();
    const { toleranciaTotalPorcentaje } = await toleranciasCompraService.obtener();
    const letraConIva =
      condicionIva === CondicionIva.RESPONSABLE_INSCRIPTO ? LetraComprobanteProveedor.A : LetraComprobanteProveedor.B;
    const habitual = proveedor.condicionPagoHabitual;
    return {
      letra:
        proveedor.condicionTributaria === CondicionTributaria.IVA ? letraConIva : LetraComprobanteProveedor.C,
      toleranciaTotal: Number(toleranciaTotalPorcentaje),
      tasaInteresMoraAnual: proveedor.tasaInteresMoraAnual,
      condicionPago: habitual?.activo ? habitual : null,
    };
  },

  /** Adjunta el comprobante escaneado, validado por su contenido. Una sola vez: no se reemplaza. */
  async adjuntarArchivo(id: number, contenido: unknown): Promise<DetalleComprobante> {
    const tipo = tipoDeDocumento(contenido);
    if (!tipo) throw new ApiError(ERRORES.ARCHIVO_FORMATO);
    await em().transactional(async () => {
      const comprobante = await em().findOneOrFail(
        ComprobanteProveedor,
        { id },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      );
      if (comprobante.archivo) throw new ApiError(ERRORES.ARCHIVO_YA_ADJUNTO);
      const { clave } = await archivosService.guardar(contenido as Buffer, tipo);
      comprobante.archivo = clave;
      await em().flush();
    });
    return comprobantesProveedorService.obtener(id);
  },

  /** Comprobante escaneado para descargar; 404 si no lo tiene. */
  async archivo(id: number): Promise<DocumentoAdjunto> {
    const comprobante = await buscarOFallar(ComprobanteProveedor, id, { refresh: true });
    const archivo = comprobante.archivo ? await archivosService.obtener(comprobante.archivo) : null;
    if (!archivo) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
    const nombre = denominacionDe(comprobante).toLowerCase().replace(/\s+/g, '-');
    return { contenido: archivo.contenido, tipo: archivo.tipo, nombre: `${nombre}.${extensionDeDocumento(archivo.tipo)}` };
  },
};

/** Orden de un comprobante: la de sus líneas, que son todas de la misma. Requiere `lineas.lineaOrden.orden`. */
export function ordenDe(comprobante: ComprobanteProveedor): OrdenCompra | null {
  return (
    comprobante.lineas.getItems().find((linea: LineaComprobanteProveedor) => linea.lineaOrden)?.lineaOrden?.orden ?? null
  );
}
