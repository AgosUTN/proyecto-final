import type { FilterQuery } from '@mikro-orm/mysql';
import { em } from '../../shared/db/orm';
import { EstadoOrdenCompra } from '../ordenes-compra/orden-compra.entity';
import { TipoProducto } from '../productos/producto.entity';
import { RecepcionMercaderia } from '../recepciones/recepcion-mercaderia.entity';
import { lineaDeItem, remitosDeLineas } from '../recepciones/recepciones.consumo';
import { agruparItems, claveDeItem } from '../recepciones/recepciones.items';
import { rangoFacturable, type RangoFacturable } from '../recepciones/recepciones.reposicion';
import {
  ComprobanteProveedor,
  EstadoComprobanteProveedor,
  TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';
import { repartir, type CoberturaDeLinea, type Reparto } from './comprobantes-proveedor.reparto';
import { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

/**
 * Grupos de facturas y remitos asociados entre sí (decisiones de implementación, COMPROBANTE_PROVEEDOR, «Imputación»).
 * Cargan los documentos no anulados y calculan qué cubre cada remito; no cambian ningún estado.
 */

/** Documentos asociados entre sí, con el reparto de los remitos entre las facturas. */
export interface GrupoDeImputacion {
  facturas: ComprobanteProveedor[];
  recepciones: RecepcionMercaderia[];
  /** Unidades acreditadas que cuentan para la imputación, por línea de factura. */
  acreditadas: Map<number, number>;
  reparto: Reparto;
}

/** Cómo quedó una línea de factura frente a sus remitos. */
export enum CoberturaLineaFactura {
  CUBIERTA = 'CUBIERTA',
  /** Factura unidades que todavía pueden llegar en un remito. */
  ESPERA_REMITO = 'ESPERA_REMITO',
  /** Sus remitos declaran unidades que ninguna factura incluye. */
  ESPERA_FACTURA = 'ESPERA_FACTURA',
  /** Factura más de lo que puede llegar. */
  EXCEDE = 'EXCEDE',
}

const POBLAR_FACTURA = [
  'proveedor',
  'orden',
  'recepciones',
  'lineas.variante.producto',
  'lineas.lineaOrden.orden',
] as const;
const POBLAR_RECEPCION = ['proveedor', 'ordenes', 'facturas', 'lineas.variante.producto', 'lineas.lineaOrden.orden'] as const;

/** Facturas que cuentan: las no anuladas. */
const FACTURA_VIGENTE = {
  tipo: TipoComprobanteProveedor.FACTURA,
  estado: { $ne: EstadoComprobanteProveedor.ANULADO },
} as const;

/** Clave que comparten una línea de factura y un ítem de remito: su línea de orden o, sin ella, su variante. */
export function claveDeLineaFactura(linea: LineaComprobanteProveedor): string {
  return claveDeItem({ lineaOrdenId: linea.lineaOrden?.id ?? null, varianteId: linea.variante.id });
}

/** Si la línea es de un servicio: se imputa contra su línea de orden y no espera remitos. Requiere el producto. */
export function esDeServicio(linea: LineaComprobanteProveedor): boolean {
  return linea.variante.producto.tipo === TipoProducto.SERVICIO;
}

/** Si la factura llegó antes que el remito: consume su orden y espera la mercadería. */
export function llegoPrimero(factura: ComprobanteProveedor): boolean {
  return factura.orden != null;
}

/** Si la línea de orden se cerró con faltante (RNS-OC-07): no van a llegar más unidades. Requiere `lineaOrden.orden`. */
function estaCerrada(linea: LineaComprobanteProveedor): boolean {
  return linea.lineaOrden?.orden.estado === EstadoOrdenCompra.COMPLETADA_CON_FALTANTE;
}

/**
 * Cobertura de una línea de factura (decisiones de implementación, COMPROBANTE_PROVEEDOR). Lo que excede a los remitos
 * espera otro solo si la factura llegó primero y su orden no se cerró con faltante.
 */
export function coberturaDe(
  factura: ComprobanteProveedor,
  linea: LineaComprobanteProveedor,
  { sinRemito, esperaFactura }: Pick<CoberturaDeLinea, 'sinRemito' | 'esperaFactura'>,
): CoberturaLineaFactura {
  if (sinRemito > 0) {
    return llegoPrimero(factura) && !estaCerrada(linea)
      ? CoberturaLineaFactura.ESPERA_REMITO
      : CoberturaLineaFactura.EXCEDE;
  }
  return esperaFactura ? CoberturaLineaFactura.ESPERA_FACTURA : CoberturaLineaFactura.CUBIERTA;
}

/** Unidades acreditadas de una línea de factura por sus notas no anuladas. */
export interface Acreditacion {
  /** Todas, también las que cubren una incidencia: limitan lo que todavía puede acreditarse. */
  total: number;
  /** Las facturadas de más: cuentan para la imputación. */
  imputables: number;
}

/** Unidades acreditadas de cada línea de esas facturas. Una sola consulta; las líneas sin notas no figuran. */
export async function acreditaciones(facturas: readonly ComprobanteProveedor[]): Promise<Map<number, Acreditacion>> {
  const resultado = new Map<number, Acreditacion>();
  if (facturas.length === 0) return resultado;
  const notas = await em().find(
    LineaComprobanteProveedor,
    {
      cantidad: { $gt: 0 },
      comprobante: {
        facturaOriginal: { $in: facturas.map((factura) => factura.id) },
        estado: { $ne: EstadoComprobanteProveedor.ANULADO },
      },
    },
    { populate: ['comprobante'], refresh: true },
  );
  const porFactura = new Map(facturas.map((factura) => [factura.id, factura]));
  for (const nota of notas) {
    const factura = porFactura.get(nota.comprobante.facturaOriginal!.id)!;
    const linea = factura.lineas.getItems().find((l) => claveDeLineaFactura(l) === claveDeLineaFactura(nota));
    if (!linea) continue;
    const propia = resultado.get(linea.id) ?? { total: 0, imputables: 0 };
    propia.total += nota.cantidad;
    if (!nota.lineaRecepcion) propia.imputables += nota.cantidad;
    resultado.set(linea.id, propia);
  }
  return resultado;
}

/** Ítems de una recepción con lo que declara cada uno. Requiere las líneas cargadas. */
function itemsDe(recepcion: RecepcionMercaderia) {
  return agruparItems(recepcion.lineas.getItems().map(lineaDeItem))
    .filter((item) => item.remito > 0)
    .map((item) => ({ recepcionId: recepcion.id, clave: claveDeItem(item), lineaOrdenId: item.lineaOrdenId, declarado: item.remito }));
}

/** Separa los documentos en grupos: facturas y remitos asociados entre sí, directa o indirectamente. */
function separar(
  facturas: ComprobanteProveedor[],
  recepciones: RecepcionMercaderia[],
): { facturas: ComprobanteProveedor[]; recepciones: RecepcionMercaderia[] }[] {
  const recepcionesPorId = new Map(recepciones.map((recepcion) => [recepcion.id, recepcion]));
  const vistasFacturas = new Set<ComprobanteProveedor>();
  const vistasRecepciones = new Set<RecepcionMercaderia>();

  const recorrer = (inicial: ComprobanteProveedor | null, recepcion: RecepcionMercaderia | null) => {
    const grupo = { facturas: [] as ComprobanteProveedor[], recepciones: [] as RecepcionMercaderia[] };
    const pendientes = [...(inicial ? [inicial] : [])];
    const remitos = [...(recepcion ? [recepcion] : [])];
    while (pendientes.length > 0 || remitos.length > 0) {
      const factura = pendientes.pop();
      if (factura && !vistasFacturas.has(factura)) {
        vistasFacturas.add(factura);
        grupo.facturas.push(factura);
        for (const { id } of factura.recepciones.getItems()) {
          const asociada = recepcionesPorId.get(id);
          if (asociada) remitos.push(asociada);
        }
      }
      const remito = remitos.pop();
      if (remito && !vistasRecepciones.has(remito)) {
        vistasRecepciones.add(remito);
        grupo.recepciones.push(remito);
        pendientes.push(...facturas.filter((f) => f.recepciones.getItems().some(({ id }) => id === remito.id)));
      }
    }
    grupo.facturas.sort((a, b) => a.id - b.id);
    grupo.recepciones.sort((a, b) => a.id - b.id);
    return grupo;
  };

  return [
    ...facturas.flatMap((factura) => (vistasFacturas.has(factura) ? [] : [recorrer(factura, null)])),
    ...recepciones.flatMap((recepcion) => (vistasRecepciones.has(recepcion) ? [] : [recorrer(null, recepcion)])),
  ];
}

/** Calcula el reparto de cada grupo. Las líneas de servicio no participan: no tienen remito. */
async function calcular(facturas: ComprobanteProveedor[], recepciones: RecepcionMercaderia[]): Promise<GrupoDeImputacion[]> {
  const notas = await acreditaciones(facturas);
  const lineaOrdenIds = new Set(
    recepciones.flatMap((recepcion) =>
      recepcion.lineas.getItems().flatMap((linea) => (linea.lineaOrden ? [linea.lineaOrden.id] : [])),
    ),
  );
  const remitos = await remitosDeLineas([...lineaOrdenIds]);

  return separar(facturas, recepciones).map((grupo): GrupoDeImputacion => {
    const items = grupo.recepciones.flatMap(itemsDe);
    const delGrupo = new Set(grupo.recepciones.map((recepcion) => recepcion.id));
    const rangos = new Map<string, RangoFacturable>();
    for (const { clave, lineaOrdenId } of items) {
      if (lineaOrdenId !== null && !rangos.has(clave)) {
        rangos.set(clave, rangoFacturable(remitos.get(lineaOrdenId) ?? [], delGrupo));
      }
    }
    const reparto = repartir(
      grupo.facturas.map((factura) => ({
        id: factura.id,
        imputada: factura.estado === EstadoComprobanteProveedor.IMPUTADO,
        lineas: factura.lineas
          .getItems()
          .filter((linea) => !esDeServicio(linea))
          .map((linea) => ({
            id: linea.id,
            clave: claveDeLineaFactura(linea),
            neta: linea.cantidad - (notas.get(linea.id)?.imputables ?? 0),
          })),
      })),
      items,
      rangos,
    );
    const acreditadas = new Map([...notas].map(([id, { imputables }]) => [id, imputables]));
    return { ...grupo, acreditadas, reparto };
  });
}

function buscarFacturas(where: FilterQuery<ComprobanteProveedor>): Promise<ComprobanteProveedor[]> {
  return em().find(ComprobanteProveedor, { $and: [FACTURA_VIGENTE, where] } as FilterQuery<ComprobanteProveedor>, {
    populate: [...POBLAR_FACTURA],
    orderBy: { id: 'asc' },
    refresh: true,
  }) as Promise<ComprobanteProveedor[]>;
}

function buscarRecepciones(where: FilterQuery<RecepcionMercaderia>): Promise<RecepcionMercaderia[]> {
  return em().find(RecepcionMercaderia, where, {
    populate: [...POBLAR_RECEPCION],
    orderBy: { id: 'asc' },
    refresh: true,
  }) as Promise<RecepcionMercaderia[]>;
}

/**
 * Grupos que contienen a esas facturas o a esas recepciones. Sigue las asociaciones hasta que no aparecen documentos
 * nuevos. Lo pendiente de guardar debe estar en la base antes de llamarla, porque relee los documentos.
 */
export async function gruposDe(semilla: {
  facturas?: readonly number[];
  recepciones?: readonly number[];
}): Promise<GrupoDeImputacion[]> {
  const facturaIds = new Set(semilla.facturas ?? []);
  const recepcionIds = new Set(semilla.recepciones ?? []);
  for (let anterior = -1; anterior !== facturaIds.size + recepcionIds.size; ) {
    anterior = facturaIds.size + recepcionIds.size;
    const facturas = await em().find(
      ComprobanteProveedor,
      {
        $and: [
          FACTURA_VIGENTE,
          { $or: [{ id: { $in: [...facturaIds] } }, { recepciones: { id: { $in: [...recepcionIds] } } }] },
        ],
      } as FilterQuery<ComprobanteProveedor>,
      { populate: ['recepciones'], refresh: true },
    );
    for (const factura of facturas) {
      facturaIds.add(factura.id);
      for (const recepcion of factura.recepciones.getItems()) recepcionIds.add(recepcion.id);
    }
    // Las semillas anuladas no vuelven a buscarse: se descartan al cargar el grupo
    if (facturas.length === 0) break;
  }
  return calcular(
    await buscarFacturas({ id: { $in: [...facturaIds] } }),
    await buscarRecepciones({ id: { $in: [...recepcionIds] } }),
  );
}

/** Todos los grupos de un proveedor, para las precargas: lo que falta cubrir sale de cantidades que la base no calcula. */
export async function gruposDeProveedor(proveedorId: number): Promise<GrupoDeImputacion[]> {
  return calcular(
    await buscarFacturas({ proveedor: proveedorId }),
    await buscarRecepciones({ proveedor: proveedorId }),
  );
}
