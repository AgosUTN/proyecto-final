import type { AlicuotaDeComprobante } from '../arca/arca';
import { ivaContenidoEnCentavos } from '../../shared/dinero';
import { ALICUOTAS_ADMITIDAS } from '../arca/codigos';
import { lineasDe, type Venta } from '../ventas/venta.entity';
import { ivaDe } from '../ventas/ventas.calculo';
import type { Comprobante } from './comprobante.entity';

/** Los precios de una venta incluyen el IVA si su total no lo suma (decisiones de implementación, VENTA). */
export function preciosIncluyenIva(venta: Venta): boolean {
  return venta.totalNeto === venta.totalBruto - venta.totalDescuentos + venta.totalEnvio;
}

/** Alícuota admitida más próxima a un porcentaje calculado: 20,99 → 21. */
function alicuotaMasCercana(porcentaje: number): number {
  return ALICUOTAS_ADMITIDAS.reduce((mejor, alicuota) =>
    Math.abs(alicuota - porcentaje) < Math.abs(mejor - porcentaje) ? alicuota : mejor,
  );
}

/** Alícuota del envío, que la venta no guarda: surge del IVA que no corresponde a las líneas. */
export function alicuotaDeEnvio(venta: Venta): number {
  const incluyen = preciosIncluyenIva(venta);
  const ivaDeLineas = lineasDe(venta).reduce(
    (total, linea) => total + ivaDe(linea.subtotal, linea.alicuotaIva, incluyen),
    0,
  );
  const iva = venta.totalImpuestos - ivaDeLineas;
  const base = incluyen ? venta.totalEnvio - iva : venta.totalEnvio;
  return alicuotaMasCercana(base > 0 ? (iva * 100) / base : 0);
}

function enOrden(grupos: ReadonlyMap<number, { base: number; iva: number }>): AlicuotaDeComprobante[] {
  return [...grupos].map(([alicuota, grupo]) => ({ alicuota, ...grupo })).sort((a, b) => a.alicuota - b.alicuota);
}

/**
 * Lleva las bases y los importes a los del comprobante, en proporción: una nota de crédito parcial acredita una parte
 * de cada alícuota. El último grupo absorbe la diferencia de redondeo, de modo que las sumas son exactas.
 */
function ajustar(grupos: AlicuotaDeComprobante[], neto: number, iva: number): AlicuotaDeComprobante[] {
  const sumaBase = grupos.reduce((total, grupo) => total + grupo.base, 0);
  const sumaIva = grupos.reduce((total, grupo) => total + grupo.iva, 0);
  if (sumaBase === neto && sumaIva === iva) return grupos;
  let [restoBase, restoIva] = [neto, iva];
  return grupos.map((grupo, indice) => {
    const ultimo = indice === grupos.length - 1;
    const base = ultimo || sumaBase === 0 ? restoBase : Math.round((grupo.base * neto) / sumaBase);
    const importe = ultimo || sumaIva === 0 ? restoIva : Math.round((grupo.iva * iva) / sumaIva);
    restoBase -= base;
    restoIva -= importe;
    return { alicuota: grupo.alicuota, base, iva: importe };
  });
}

/**
 * IVA de un comprobante por alícuota, como lo exige ARCA: la base imponible y el impuesto de cada una, en centavos.
 * Sale de las líneas gravadas de la venta y de su envío, que lleva la alícuota general. Las bases suman el importe neto
 * del comprobante y los importes, su IVA (RNS-CMP-04). Un comprobante sin importe gravado no tiene alícuotas. La nota
 * por una devolución las toma de las líneas que acredita. Requiere las líneas de la venta y las de la nota cargadas.
 */
export function alicuotasDe(comprobante: Comprobante): AlicuotaDeComprobante[] {
  if (comprobante.importeNeto === 0 && comprobante.importeIva === 0) return [];
  const { venta } = comprobante;
  const incluyen = preciosIncluyenIva(venta);
  const grupos = new Map<number, { base: number; iva: number }>();
  const sumar = (alicuota: number, base: number, iva: number) => {
    const grupo = grupos.get(alicuota) ?? { base: 0, iva: 0 };
    grupos.set(alicuota, { base: grupo.base + base, iva: grupo.iva + iva });
  };

  const nota = comprobante.notaCredito;
  if (nota && nota.lineas.count() > 0) {
    for (const { importe, lineaVenta } of nota.lineas) {
      if (lineaVenta.alicuotaIva === 0) continue;
      const iva = ivaContenidoEnCentavos(importe, lineaVenta.alicuotaIva);
      sumar(lineaVenta.alicuotaIva, importe - iva, iva);
    }
    if (nota.importeEnvio > 0) {
      const alicuota = alicuotaDeEnvio(venta);
      const iva = ivaContenidoEnCentavos(nota.importeEnvio, alicuota);
      sumar(alicuota, nota.importeEnvio - iva, iva);
    }
    return ajustar(enOrden(grupos), comprobante.importeNeto, comprobante.importeIva);
  }

  let ivaDeLineas = 0;
  for (const linea of lineasDe(venta)) {
    if (linea.alicuotaIva === 0) continue;
    const iva = ivaDe(linea.subtotal, linea.alicuotaIva, incluyen);
    ivaDeLineas += iva;
    sumar(linea.alicuotaIva, incluyen ? linea.subtotal - iva : linea.subtotal, iva);
  }
  if (venta.totalEnvio > 0) {
    const iva = venta.totalImpuestos - ivaDeLineas;
    sumar(alicuotaDeEnvio(venta), incluyen ? venta.totalEnvio - iva : venta.totalEnvio, iva);
  }
  return ajustar(enOrden(grupos), comprobante.importeNeto, comprobante.importeIva);
}
