import type { RangoFacturable } from '../recepciones/recepciones.reposicion';

/**
 * Reparto de lo que declaran los remitos de un grupo entre sus facturas, línea por línea (decisiones de implementación,
 * COMPROBANTE_PROVEEDOR, «Imputación»). Es el único lugar que compara lo facturado con los remitos: lo usan la
 * imputación, la ficha de la factura y las precargas. No consulta la base.
 */

/** Línea de factura que se compara con los remitos. */
export interface LineaDeReparto {
  id: number;
  /** Línea de orden o variante que comparte con los remitos. */
  clave: string;
  /** Lo facturado menos las notas de crédito que cuentan para la imputación. */
  neta: number;
}

export interface FacturaDeReparto {
  id: number;
  /** Las IMPUTADAS se cubren primero y no cambian. */
  imputada: boolean;
  lineas: LineaDeReparto[];
}

/** Ítem de un remito del grupo. */
export interface ItemDeReparto {
  recepcionId: number;
  clave: string;
  declarado: number;
}

/** Lo que resulta de comparar una línea de factura con los remitos. */
export interface CoberturaDeLinea {
  /** Unidades de los remitos que corresponden a la línea, incluidas las que todavía esperan una factura. */
  remito: number;
  /** Unidades facturadas que ningún remito del grupo declara. */
  sinRemito: number;
  /** Unidades declaradas por los remitos que ninguna factura del grupo incluye. Se informan en la última factura. */
  sinFactura: number;
  /** Si el ítem tiene unidades sin factura: ninguna de sus facturas está cubierta hasta que llegue la que falta. */
  esperaFactura: boolean;
}

export interface Reparto {
  lineas: Map<number, CoberturaDeLinea>;
  /** Unidades sin factura de cada ítem de remito: `recepcionId|clave`. Solo figuran las mayores que 0. */
  sinFactura: Map<string, number>;
}

export const claveDeRemito = (recepcionId: number, clave: string) => `${recepcionId}|${clave}`;

/**
 * Reparte cada línea: los remitos cubren primero a las facturas imputadas y después a las demás, por orden de registro.
 * `rangos` informa, por clave, lo que hay para facturar contando las reposiciones; sin rango rige lo declarado.
 */
export function repartir(
  facturas: readonly FacturaDeReparto[],
  items: readonly ItemDeReparto[],
  rangos: ReadonlyMap<string, RangoFacturable> = new Map(),
): Reparto {
  const ordenadas = [...facturas].sort((a, b) => Number(b.imputada) - Number(a.imputada) || a.id - b.id);
  const claves = new Set([
    ...ordenadas.flatMap((factura) => factura.lineas.map((linea) => linea.clave)),
    ...items.map((item) => item.clave),
  ]);
  const reparto: Reparto = { lineas: new Map(), sinFactura: new Map() };

  for (const clave of claves) {
    const propios = items.filter((item) => item.clave === clave).sort((a, b) => a.recepcionId - b.recepcionId);
    const declarado = propios.reduce((total, item) => total + item.declarado, 0);
    const { minimo, maximo } = rangos.get(clave) ?? { minimo: declarado, maximo: declarado };
    const lineas = ordenadas.flatMap((factura) => factura.lineas.filter((linea) => linea.clave === clave));

    let cubierto = 0;
    const propias = lineas.map((linea) => {
      const propia = Math.min(linea.neta, Math.max(maximo - cubierto, 0));
      cubierto += propia;
      return propia;
    });
    const faltaFacturar = Math.max(minimo - cubierto, 0);
    lineas.forEach((linea, indice) => {
      const propia = propias[indice]!;
      const sinFactura = indice === lineas.length - 1 ? faltaFacturar : 0;
      reparto.lineas.set(linea.id, {
        remito: propia + sinFactura,
        sinRemito: linea.neta - propia,
        sinFactura,
        esperaFactura: faltaFacturar > 0,
      });
    });

    // Con lo cubierto dentro del rango, lo que resta es reposición y no espera una factura
    if (cubierto >= minimo && lineas.length > 0) continue;
    let restante = cubierto;
    // Lo repuesto con seguridad se descuenta de los últimos remitos, que son los que reponen
    let repuesto = declarado - maximo;
    const libres = new Map<ItemDeReparto, number>();
    for (const item of [...propios].reverse()) {
      const descuento = Math.min(repuesto, item.declarado);
      repuesto -= descuento;
      libres.set(item, item.declarado - descuento);
    }
    for (const item of propios) {
      const libre = libres.get(item)!;
      const tomado = Math.min(restante, libre);
      restante -= tomado;
      if (libre > tomado) reparto.sinFactura.set(claveDeRemito(item.recepcionId, clave), libre - tomado);
    }
  }
  return reparto;
}
