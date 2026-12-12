import { formatearArs } from '@core/formatters/ars.pipe';
import { atributosDe } from '@core/ventas/ticket';
import { PlanCuotas, textoDeVencimientos } from '@shared/data-access/vencimientos';
import { EstadoOrdenCompra, LineaOrdenCompraDto } from './models/orden-compra.dto';

/** Límites de las decisiones de implementación (ORDEN_COMPRA), los mismos que valida el backend. */
export const LINEAS_MAXIMAS = 100;
export const CANTIDAD_MAXIMA = 100_000;
export const OBSERVACIONES_MAXIMAS = 1000;
export const MOTIVO_CIERRE_MAXIMO = 500;
/** Mayor importe que admite una columna DECIMAL(12,2). */
export const PRECIO_MAXIMO = 9_999_999_999.99;

const ZONA_ARGENTINA = 'America/Argentina/Buenos_Aires';
/** `en-CA` escribe la fecha como `AAAA-MM-DD`. */
const DIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_ARGENTINA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Día de hoy en Argentina, como `AAAA-MM-DD`: el que la API asigna como fecha de emisión. */
export function diaDeHoy(ahora = new Date()): string {
  return DIA.format(ahora);
}

/** Suma días a un día calendario `AAAA-MM-DD`. */
export function sumarDias(dia: string, dias: number): string {
  const [anio, mes, numero] = dia.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, numero + dias)).toISOString().slice(0, 10);
}

/** «1 línea», «12 unidades». */
export function cantidad(n: number, singular: string, plural: string): string {
  return n === 1 ? `1 ${singular}` : `${n.toLocaleString('es-AR')} ${plural}`;
}

/** Stock de la variante de un bien al cargarla en una orden. */
export interface StockDeVariante {
  disponible: number;
  /** Pedido a proveedores y todavía no recibido. */
  pendiente: number;
  /** Stock mínimo del producto. */
  stockMinimo: number;
  /** Lo disponible más lo pendiente no alcanza el mínimo: el mismo criterio del filtro «Solo bajo el stock mínimo». */
  bajo: boolean;
}

/** Stock de una variante elegible; `null` en un servicio, que no tiene stock. */
export function stockDeVariante(v: {
  disponible: number | null;
  pendiente: number | null;
  stockMinimo: number | null;
}): StockDeVariante | null {
  if (v.disponible === null || v.pendiente === null || v.stockMinimo === null) return null;
  return {
    disponible: v.disponible,
    pendiente: v.pendiente,
    stockMinimo: v.stockMinimo,
    bajo: v.disponible + v.pendiente < v.stockMinimo,
  };
}

/** Cierra una oración con el nombre de un registro sin duplicar su punto final: «Cristalería del Sur S.A.». */
export function cierreDeOracion(texto: string): string {
  return texto.endsWith('.') ? texto : `${texto}.`;
}

/** Producto y atributos de una variante: «Copa de vino · Ámbar · 350 ml». */
export function nombreVariante(v: {
  producto: string;
  color: string | null;
  material: string | null;
  tamanio: string | null;
}): string {
  const atributos = atributosDe(v);
  return atributos ? `${v.producto} · ${atributos}` : v.producto;
}

/** Cantidad y precio de una línea que se está cargando: sin valor mientras el campo está vacío. */
export interface LineaCargada {
  cantidadSolicitada: number | null;
  precioUnitario: number | null;
}

const enCentavos = (importe: number) => Math.round(importe * 100);

/** Subtotal de una línea: cantidad × precio unitario, o `null` si falta alguno de los dos. */
export function subtotalDe({ cantidadSolicitada, precioUnitario }: LineaCargada): number | null {
  if (cantidadSolicitada === null || precioUnitario === null) return null;
  if (!Number.isInteger(cantidadSolicitada) || cantidadSolicitada < 1) return null;
  return (enCentavos(precioUnitario) * cantidadSolicitada) / 100;
}

/** Unidades y monto total de las líneas, en pesos. Las líneas incompletas no suman. */
export function totalesDe(lineas: readonly LineaCargada[]): { unidades: number; total: number } {
  let unidades = 0;
  let centavos = 0;
  for (const linea of lineas) {
    const subtotal = subtotalDe(linea);
    if (subtotal === null) continue;
    unidades += linea.cantidadSolicitada ?? 0;
    centavos += enCentavos(subtotal);
  }
  return { unidades, total: centavos / 100 };
}

/** Importe que falta para alcanzar el monto mínimo de compra del proveedor; 0 si lo alcanza (RNS-OC-09). */
export function faltanteDelMinimo(total: number, minimo: number): number {
  return Math.max(0, enCentavos(minimo) - enCentavos(total)) / 100;
}

/** Plan de cuotas: «3 cuotas, a 30, 60 y 90 días de la factura». */
export function textoDelPlan(plan: PlanCuotas): string {
  const vencimientos = textoDeVencimientos(plan);
  return `${cantidad(plan.cantidadCuotas, 'cuota', 'cuotas')}, ${vencimientos.charAt(0).toLowerCase()}${vencimientos.slice(1)}`;
}

/**
 * Nota de los totales mientras se carga la orden: el importe estimado de cada cuota y si el total alcanza el monto
 * mínimo de compra. Sin total, no hay nota.
 */
export function notaDeTotales(total: number, cuotas: number | null, minimo: number): string | null {
  if (total <= 0) return null;
  const partes: string[] = [];
  if (cuotas !== null && cuotas > 0) {
    const importe = formatearArs(Math.round(total / cuotas));
    partes.push(
      cuotas === 1 ? `Una cuota de ${importe}.` : `${cuotas} cuotas estimadas de ${importe}.`,
    );
  }
  if (minimo > 0 && faltanteDelMinimo(total, minimo) === 0) {
    partes.push(`Alcanza el mínimo de compra de ${formatearArs(minimo)}.`);
  }
  return partes.length ? partes.join(' ') : null;
}

/** Línea guardada que recibió o facturó alguna cantidad: la orden tiene un remito o una factura registrados. */
function conDocumentos(lineas: readonly LineaOrdenCompraDto[]): boolean {
  return lineas.some(
    (l) => l.cantidadConsumida > 0 || l.cantidadRecibida > 0 || l.cantidadFacturada > 0,
  );
}

/** Acciones de negocio de una orden según su estado (decisiones de implementación, ORDEN_COMPRA). */
export interface AccionesOrden {
  /** Solo una orden enviada sin remitos ni facturas. */
  cancelar: boolean;
  /** Solo una orden parcialmente recibida (RNS-OC-07). */
  cerrarConFaltante: boolean;
}

/**
 * Acciones disponibles. Con las líneas (detalle), una orden enviada que ya consumió alguna cantidad con un remito o una
 * factura no se ofrece para cancelar; en el listado solo se conoce el estado y la API repite el control.
 */
export function accionesDe(
  estado: EstadoOrdenCompra,
  lineas: readonly LineaOrdenCompraDto[] | null = null,
): AccionesOrden {
  return {
    cancelar: estado === 'ENVIADA' && !(lineas && conDocumentos(lineas)),
    cerrarConFaltante: estado === 'PARCIALMENTE_RECIBIDA',
  };
}

/** Qué admite la orden en su estado, para la bajada de su ficha: por qué se cancela, se cierra o ya no cambia. */
export function situacionDe(
  estado: EstadoOrdenCompra,
  lineas: readonly LineaOrdenCompraDto[],
): string {
  switch (estado) {
    case 'ENVIADA':
      return conDocumentos(lineas)
        ? 'Una orden emitida no se modifica. Ya no puede cancelarse porque tiene un remito o una factura registrados.'
        : 'Una orden emitida no se modifica. Puede cancelarse mientras no tenga remitos ni facturas.';
    case 'PARCIALMENTE_RECIBIDA':
      return 'Una orden emitida no se modifica. Ya no puede cancelarse porque tiene remitos o facturas registrados; puede cerrarse con faltante.';
    case 'COMPLETADA':
      return 'Orden completada. Una orden emitida no se modifica.';
    case 'COMPLETADA_CON_FALTANTE':
      return 'Orden cerrada con faltante. No admite nuevos remitos ni facturas.';
    case 'CANCELADA':
      return 'Orden cancelada. No admite remitos ni facturas.';
  }
}
