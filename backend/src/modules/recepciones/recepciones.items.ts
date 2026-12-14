import { EstadoProducto, ResolucionIncidencia } from './linea-recepcion.entity';

/**
 * Ítems del remito (decisiones de implementación, RECEPCIÓN_MERCADERÍA): las líneas de una misma línea de orden o, sin
 * línea de orden, de una misma variante, con una línea por estado. Es el único lugar que calcula el faltante, el
 * sobrante, el consumo y lo liberado de un ítem: lo usan el registro, las incidencias y las cantidades de la orden.
 */

/** Lo que se necesita de una línea de recepción, guardada o por guardar. */
export interface LineaDeItem {
  lineaOrdenId: number | null;
  varianteId: number;
  estado: EstadoProducto;
  cantidadRemito: number;
  cantidadRecibida: number;
  resolucion: ResolucionIncidencia | null;
}

export interface Item<L extends LineaDeItem> {
  lineaOrdenId: number | null;
  varianteId: number;
  /** En el orden en que llegaron. */
  lineas: L[];
  /** La CONFORME o, si no la tiene, la primera no conforme: lleva la cantidad del remito (RNS-REC-08). */
  principal: L;
  /** Cantidad que declara el remito para el ítem. */
  remito: number;
  /** Suma de lo recibido en todos los estados. */
  recibida: number;
  /** Lo que dice el remito y no llegó. */
  faltante: number;
  /** Lo que llegó de más sobre el remito. */
  sobrante: number;
  /** Unidades que el ítem tomó de su línea de orden: la mayor de su cantidad del remito y su cantidad recibida. */
  consumo: number;
  /** Unidades no recibidas que liberó la resolución ESPERAR_REPOSICION para que otro remito las consuma. */
  liberado: number;
}

/** Ítem al que pertenece una línea: su línea de orden o, sin ella, su variante. */
export function claveDeItem(linea: Pick<LineaDeItem, 'lineaOrdenId' | 'varianteId'>): string {
  return linea.lineaOrdenId !== null ? `orden:${linea.lineaOrdenId}` : `variante:${linea.varianteId}`;
}

/** Combinación que identifica a una línea en su recepción: su ítem y su estado. No se repite. */
export function claveDeLinea(linea: Pick<LineaDeItem, 'lineaOrdenId' | 'varianteId' | 'estado'>): string {
  return `${claveDeItem(linea)}|${linea.estado}`;
}

/** Agrupa las líneas de una recepción en sus ítems, en el orden en que aparece cada uno. */
export function agruparItems<L extends LineaDeItem>(lineas: readonly L[]): Item<L>[] {
  const grupos = new Map<string, L[]>();
  for (const linea of lineas) {
    const clave = claveDeItem(linea);
    grupos.set(clave, [...(grupos.get(clave) ?? []), linea]);
  }
  return [...grupos.values()].map((grupo) => {
    const principal = grupo.find((linea) => linea.estado === EstadoProducto.CONFORME) ?? grupo[0]!;
    const remito = grupo.reduce((total, linea) => total + linea.cantidadRemito, 0);
    const recibida = grupo.reduce((total, linea) => total + linea.cantidadRecibida, 0);
    const faltante = Math.max(remito - recibida, 0);
    const liberado = grupo
      .filter((linea) => linea.resolucion === ResolucionIncidencia.ESPERAR_REPOSICION)
      .reduce((total, linea) => total + unidadesDeIncidencia(linea, { principal, faltante }), 0);
    return {
      lineaOrdenId: principal.lineaOrdenId,
      varianteId: principal.varianteId,
      lineas: grupo,
      principal,
      remito,
      recibida,
      faltante,
      sobrante: Math.max(recibida - remito, 0),
      consumo: Math.max(remito, recibida),
      liberado,
    };
  });
}

/** Unidades que alcanza la incidencia de una línea: las no conformes y, si es la principal del ítem, su faltante. */
export function unidadesDeIncidencia<L extends LineaDeItem>(
  linea: L,
  item: Pick<Item<L>, 'principal' | 'faltante'>,
): number {
  return (
    (linea.estado !== EstadoProducto.CONFORME ? linea.cantidadRecibida : 0) +
    (linea === item.principal ? item.faltante : 0)
  );
}

/** Si la línea queda para resolver: no conforme, o principal de un ítem con faltante. */
export function tieneIncidencia<L extends LineaDeItem>(linea: L, item: Item<L>): boolean {
  return linea.estado !== EstadoProducto.CONFORME || (linea === item.principal && item.faltante > 0);
}

/**
 * Resoluciones que admite la línea (decisiones de implementación, RECEPCIÓN_MERCADERÍA): las cuatro en una no
 * conforme, que cubren también el faltante si es la principal; en una conforme con faltante, esperar la reposición,
 * la nota de crédito o aceptar la diferencia. Ninguna si ya se resolvió o no tiene incidencia.
 */
export function resolucionesPermitidas<L extends LineaDeItem>(linea: L, item: Item<L>): ResolucionIncidencia[] {
  if (linea.resolucion !== null || !tieneIncidencia(linea, item)) return [];
  if (linea.estado !== EstadoProducto.CONFORME) {
    return [
      ResolucionIncidencia.ACEPTADO,
      ResolucionIncidencia.NOTA_CREDITO_PROVEEDOR,
      ResolucionIncidencia.DEVOLUCION_AL_PROVEEDOR,
      ResolucionIncidencia.ESPERAR_REPOSICION,
    ];
  }
  return [
    ResolucionIncidencia.ESPERAR_REPOSICION,
    ResolucionIncidencia.NOTA_CREDITO_PROVEEDOR,
    ResolucionIncidencia.ACEPTADO,
  ];
}
