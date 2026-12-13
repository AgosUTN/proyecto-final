import { enCentavos, sumarImportes } from '@core/compras/documento';
import { NOMBRE_TIPO_COMPROBANTE } from '@core/estados/nombres';
import { formatearArs } from '@core/formatters/ars.pipe';
import { sumarDias } from '@core/formatters/dia';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad } from '@core/formatters/texto';
import { PlanCuotas } from '@shared/data-access/vencimientos';
import {
  ComprobanteDetalleDto,
  ComprobanteFilaDto,
  LineaPorFacturarDto,
  OrdenDeFacturaDto,
  OrdenPorFacturarDto,
  RemitoPorFacturarDto,
  VarianteElegibleDto,
} from './models/comprobante.dto';

/** Límites de las decisiones de implementación (COMPROBANTE_PROVEEDOR), los mismos que valida el backend. */
export const LINEAS_MAXIMAS = 200;
export const REMITOS_MAXIMOS = 20;
export const CANTIDAD_MAXIMA = 100_000;
export const PUNTO_VENTA_MAXIMO = 99_999;
export const NUMERO_MAXIMO = 99_999_999;
export const MOTIVO_MAXIMO = 500;

const fecha = new FechaPipe();

// --- Ítems de una factura ---------------------------------------------------------------------

/** Contra qué se registra una factura: la orden que consume, los remitos que llegaron antes o ninguno (servicios). */
export type Asociacion = 'ORDEN' | 'REMITOS' | 'NINGUNA';

/** Lo que puede facturar una línea, con lo que informan la orden o los remitos. */
export interface ItemFactura {
  /** Identifica al ítem: su línea de orden o, sin ella, su variante. Es el valor del selector de la línea. */
  clave: string;
  lineaOrdenId: number | null;
  variante: Pick<
    LineaPorFacturarDto,
    'varianteId' | 'codigoSku' | 'producto' | 'color' | 'material' | 'tamanio'
  >;
  /** Lo que falta facturar: de la orden, sin tolerancia, o de los remitos. 0 en una variante que no figura en ellos. */
  pendiente: number;
  /** Máximo según la tolerancia de cantidad. Nulo contra remitos o sin orden, que no la controlan. */
  maximo: number | null;
  /** Precio de la línea de orden; nulo sin ella. */
  precioOrden: number | null;
  /** Precio máximo según la tolerancia; nulo sin línea de orden. */
  precioMaximo: number | null;
}

export function claveDeItem(linea: { lineaOrdenId: number | null; varianteId: number }): string {
  return linea.lineaOrdenId !== null
    ? `orden:${linea.lineaOrdenId}`
    : `variante:${linea.varianteId}`;
}

function itemDe(linea: LineaPorFacturarDto): ItemFactura {
  return {
    clave: claveDeItem(linea),
    lineaOrdenId: linea.lineaOrdenId,
    variante: linea,
    pendiente: linea.pendiente,
    maximo: linea.maximo,
    precioOrden: linea.precioUnitario,
    precioMaximo: linea.precioMaximo,
  };
}

export function itemsDeOrden(orden: Pick<OrdenPorFacturarDto, 'lineas'>): ItemFactura[] {
  return orden.lineas.map(itemDe);
}

/** Órdenes de los remitos, sin repetir. Una factura corresponde a una sola. */
export function ordenesDeRemitos(
  remitos: readonly Pick<RemitoPorFacturarDto, 'ordenes'>[],
): OrdenDeFacturaDto[] {
  return [...new Map(remitos.flatMap((r) => r.ordenes).map((o) => [o.id, o])).values()];
}

/**
 * Ítems de los remitos que puede cubrir la factura: los de su orden y los que no figuran en ninguna. Un ítem que está en
 * varios remitos se factura en una sola línea, con la suma de sus cantidades.
 */
export function itemsDeRemitos(
  remitos: readonly Pick<RemitoPorFacturarDto, 'lineas'>[],
  ordenId: number | null,
): ItemFactura[] {
  const items = new Map<string, ItemFactura>();
  for (const linea of remitos.flatMap((r) => r.lineas)) {
    if (linea.ordenId !== null && linea.ordenId !== ordenId) continue;
    const item = itemDe(linea);
    const anterior = items.get(item.clave);
    items.set(item.clave, {
      ...item,
      pendiente: item.pendiente + (anterior?.pendiente ?? 0),
    });
  }
  return [...items.values()];
}

/**
 * Ítem de una variante que no figura en lo invocado. Contra una orden supera siempre la tolerancia de cantidad; en una
 * factura sin orden no hay nada que controlar.
 */
export function itemSuelto(variante: VarianteElegibleDto, asociacion: Asociacion): ItemFactura {
  return {
    clave: claveDeItem({ lineaOrdenId: null, varianteId: variante.varianteId }),
    lineaOrdenId: null,
    variante,
    pendiente: 0,
    maximo: asociacion === 'ORDEN' ? 0 : null,
    precioOrden: null,
    precioMaximo: null,
  };
}

// --- Controles contra la orden ------------------------------------------------------------------

/** Diferencia de un valor contra el de la orden, en porcentaje con dos decimales; `null` sin valor de referencia. */
export function desvioDe(valor: number | null, referencia: number | null): number | null {
  if (valor === null || !referencia) return null;
  return Math.round(((valor - referencia) / referencia) * 10_000) / 100;
}

const DESVIO = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

/** «+5,00 %», «0,00 %». */
export function textoDeDesvio(desvio: number): string {
  return `${DESVIO.format(desvio)} %`;
}

/** Mayor importe que admite una tolerancia, redondeado hacia abajo al centavo, igual que la API. */
export function maximoConTolerancia(importe: number, toleranciaPorcentaje: number): number {
  const factor = BigInt(10_000 + Math.round(toleranciaPorcentaje * 100));
  return Number((BigInt(enCentavos(importe)) * factor) / 10_000n) / 100;
}

/** Une una lista como en un texto: «de cantidad en 1 línea, de precio en 2 líneas y del total». */
export function enumerar(partes: readonly string[]): string {
  return partes.length < 2
    ? (partes[0] ?? '')
    : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
}

/** Tolerancias que supera una factura. */
export interface Superadas {
  cantidades: number;
  precios: number;
  total: boolean;
}

/** «La factura supera la tolerancia de precio en 1 línea.»; `null` si no supera ninguna. */
export function textoDeSuperadas({ cantidades, precios, total }: Superadas): string | null {
  const partes = [
    cantidades ? `de cantidad en ${cantidad(cantidades, 'línea', 'líneas')}` : null,
    precios ? `de precio en ${cantidad(precios, 'línea', 'líneas')}` : null,
    total ? 'total contra la orden' : null,
  ].filter((p): p is string => p !== null);
  return partes.length ? `La factura supera la tolerancia ${enumerar(partes)}.` : null;
}

// --- Cuotas -------------------------------------------------------------------------------------

export interface CuotaPrevista {
  importe: number;
  vencimiento: string;
}

/**
 * Cuotas que generará la factura al imputarse (decisiones de implementación, COMPROMISO_PAGO): partes iguales
 * redondeadas a dos decimales, con la diferencia en la última, y vencimientos contados desde la emisión.
 */
export function cuotasDe(total: number, plan: PlanCuotas, fechaEmision: string): CuotaPrevista[] {
  const centavos = enCentavos(total);
  const parte = Math.round(centavos / plan.cantidadCuotas);
  return Array.from({ length: plan.cantidadCuotas }, (_, i) => ({
    importe:
      (i === plan.cantidadCuotas - 1 ? centavos - parte * (plan.cantidadCuotas - 1) : parte) / 100,
    vencimiento: sumarDias(fechaEmision, plan.diasPrimeraCuota + i * plan.diasEntreCuotas),
  }));
}

/** «3 cuotas de $125.810,40, con vencimiento el 05/01/2027, el 04/02/2027 y el 06/03/2027». */
export function textoDeCuotas(cuotas: readonly CuotaPrevista[]): string {
  const [primera] = cuotas;
  if (!primera) return '';
  if (cuotas.length === 1) {
    return `1 cuota de ${formatearArs(primera.importe)}, con vencimiento el ${fecha.transform(primera.vencimiento)}`;
  }
  const ultima = cuotas.at(-1)!;
  const vencimientos =
    cuotas.length <= 6
      ? enumerar(cuotas.map((c) => `el ${fecha.transform(c.vencimiento)}`))
      : `entre el ${fecha.transform(primera.vencimiento)} y el ${fecha.transform(ultima.vencimiento)}`;
  return `${cuotas.length} cuotas de ${formatearArs(primera.importe)}, con vencimiento ${vencimientos}`;
}

// --- Importes -------------------------------------------------------------------------------------

export interface Importes {
  importeNeto: number | null;
  importeIva: number | null;
  importeExento: number | null;
  importePercepciones: number | null;
}

/** Total del comprobante: la suma de sus cuatro importes. El sistema no calcula el IVA. */
export function totalDe(i: Importes): number {
  return sumarImportes([i.importeNeto, i.importeIva, i.importeExento, i.importePercepciones]);
}

/** Diferencia entre el neto más el exento y la suma de las líneas; 0 si coinciden. */
export function diferenciaConLineas(i: Importes, lineas: number): number {
  return (
    (enCentavos(i.importeNeto ?? 0) + enCentavos(i.importeExento ?? 0) - enCentavos(lineas)) / 100
  );
}

// --- Nota de crédito ------------------------------------------------------------------------------

/** Lo que acredita una línea de nota de crédito: unidades, un importe o una incidencia de un remito. */
export const CONCEPTO_UNIDADES = 'UNIDADES';
export const CONCEPTO_IMPORTE = 'IMPORTE';
const PREFIJO_INCIDENCIA = 'INCIDENCIA:';

export function conceptoDeIncidencia(lineaRecepcionId: number): string {
  return `${PREFIJO_INCIDENCIA}${lineaRecepcionId}`;
}

/** Línea de recepción que cubre el concepto; `null` si no cubre una incidencia. */
export function incidenciaDeConcepto(concepto: string): number | null {
  return concepto.startsWith(PREFIJO_INCIDENCIA)
    ? Number(concepto.slice(PREFIJO_INCIDENCIA.length))
    : null;
}

/** Línea propuesta para una nota de crédito. */
export interface LineaPropuesta {
  lineaFacturaId: number;
  concepto: string;
  cantidad: number;
  precioUnitario: number;
}

/**
 * Líneas con las que se precarga la nota de crédito: las incidencias de los remitos que esperan una y las unidades que
 * la factura declara de más. Sin ninguna de las dos, se agregan a mano.
 */
export function lineasPropuestas(
  factura: Pick<ComprobanteDetalleDto, 'lineas' | 'incidenciasPorAcreditar'>,
): LineaPropuesta[] {
  const precios = new Map(factura.lineas.map((l) => [l.id, l.precioUnitario]));
  return [
    ...factura.incidenciasPorAcreditar.map((i) => ({
      lineaFacturaId: i.lineaFacturaId,
      concepto: conceptoDeIncidencia(i.lineaRecepcionId),
      cantidad: i.unidades,
      precioUnitario: precios.get(i.lineaFacturaId) ?? 0,
    })),
    ...factura.lineas
      .filter((l) => l.imputacion?.cobertura === 'EXCEDE' && l.imputacion.diferencia > 0)
      .map((l) => ({
        lineaFacturaId: l.id,
        concepto: CONCEPTO_UNIDADES,
        cantidad: l.imputacion!.diferencia,
        precioUnitario: l.precioUnitario,
      })),
  ];
}

// --- Ficha ------------------------------------------------------------------------------------------

/** «Factura A 0003-00012399», «Nota de crédito A 0001-00000045». */
export function tituloDe(c: Pick<ComprobanteFilaDto, 'tipo' | 'denominacion'>): string {
  // La denominación es «FA-A 0003-00012399»: el tipo se escribe completo
  return `${NOMBRE_TIPO_COMPROBANTE[c.tipo]} ${c.denominacion.slice(c.denominacion.indexOf('-') + 1)}`;
}

/** Qué significa el estado del comprobante, para la bajada de su ficha. */
export function situacionDe(
  c: Pick<ComprobanteDetalleDto, 'tipo' | 'estado' | 'lineas' | 'compromisos'>,
): string {
  if (c.estado === 'ANULADO') return 'Comprobante anulado. No admite cambios.';
  if (c.tipo === 'NOTA_CREDITO') return 'Su importe suma al saldo a favor del proveedor.';
  if (c.estado === 'IMPUTADO') {
    return `Imputada: generó ${cantidad(c.compromisos.length, 'compromiso de pago', 'compromisos de pago')}.`;
  }
  if (c.estado === 'OBSERVADO') {
    return 'Factura más de lo que corresponde: no se imputa ni genera compromisos hasta resolverla.';
  }
  const coberturas = new Set(c.lineas.map((l) => l.imputacion?.cobertura));
  if (coberturas.has('ESPERA_REMITO')) {
    return 'Espera el remito de su mercadería para imputarse y generar los compromisos de pago.';
  }
  if (coberturas.has('ESPERA_FACTURA')) {
    return 'Sus remitos declaran unidades que ninguna factura incluye: espera la factura que las cubra.';
  }
  return 'Espera que se resuelva otra factura observada de los mismos documentos.';
}

/** Por qué el comprobante no puede anularse; `null` si puede o si ya está anulado. */
export function textoDeImpedimento(
  impedimento: ComprobanteDetalleDto['impedimentoAnulacion'],
): string | null {
  switch (impedimento) {
    case 'CON_PAGOS':
      return 'No puede anularse porque tiene compromisos pagados.';
    case 'CON_NOTAS':
      return 'No puede anularse porque tiene notas de crédito vigentes.';
    case 'CON_REMITOS':
      return 'No puede anularse porque tiene remitos registrados contra ella: se corrige con notas de crédito.';
    case 'SALDO_UTILIZADO':
      return 'No puede anularse porque el saldo a favor que generó ya se utilizó.';
    case null:
      return null;
  }
}
