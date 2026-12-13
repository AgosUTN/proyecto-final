import { ivaContenidoEnCentavos } from '../../shared/dinero';
import type { LineaVenta } from '../ventas/linea-venta.entity';
import { lineasDe, type Venta } from '../ventas/venta.entity';
import { ivaDe } from '../ventas/ventas.calculo';
import { alicuotaDeEnvio, preciosIncluyenIva } from './comprobantes.alicuotas';
import type { LineaNotaCredito, NotaCredito } from './nota-credito.entity';

/** Línea de una venta con lo que sus notas de crédito ya acreditaron. Importes en centavos, con el IVA. */
export interface LineaAcreditable {
  linea: LineaVenta;
  /** Lo que pagó el cliente por la línea. */
  importe: number;
  /** Unidades que ya se devolvieron. */
  devueltas: number;
  importeAcreditado: number;
}

/** Lo que pagó el cliente por una línea, con su IVA. */
function importeDeLinea(venta: Venta, linea: LineaVenta): number {
  const incluyen = preciosIncluyenIva(venta);
  return incluyen ? linea.subtotal : linea.subtotal + ivaDe(linea.subtotal, linea.alicuotaIva, false);
}

/** Lo que pagó el cliente por el envío, con su IVA: lo que resta del total. Requiere las líneas cargadas. */
export function importeDeEnvio(venta: Venta): number {
  if (venta.totalEnvio === 0) return 0;
  return venta.totalNeto - lineasDe(venta).reduce((total, linea) => total + importeDeLinea(venta, linea), 0);
}

/** Líneas de la venta con lo que ya acreditaron sus notas. */
export function lineasAcreditables(venta: Venta, notas: readonly NotaCredito[]): LineaAcreditable[] {
  const anteriores = notas.flatMap((nota) => nota.lineas.getItems());
  return lineasDe(venta).map((linea) => {
    const propias = anteriores.filter((anterior) => anterior.lineaVenta.id === linea.id);
    const sumar = (campo: 'cantidad' | 'importe') => propias.reduce((total, l: LineaNotaCredito) => total + l[campo], 0);
    return {
      linea,
      importe: importeDeLinea(venta, linea),
      devueltas: sumar('cantidad'),
      importeAcreditado: sumar('importe'),
    };
  });
}

/**
 * Importe de las unidades que se devuelven (RNS-DEV-05): la proporción de lo que pagó el cliente por la línea, redondeada
 * al centavo. La devolución que completa la línea lleva el resto, de modo que todas suman exactamente lo cobrado.
 */
export function importeDevuelto(acreditable: LineaAcreditable, unidades: number): number {
  const { linea, importe, devueltas, importeAcreditado } = acreditable;
  if (devueltas + unidades === linea.cantidad) return importe - importeAcreditado;
  return Math.round((importe * unidades) / linea.cantidad);
}

/** Componentes fiscales de lo que se acredita, en centavos. */
export interface ComponentesDeNota {
  importeNeto: number;
  importeExento: number;
  importeIva: number;
  importeTotal: number;
}

/** Componentes de una devolución: el IVA contenido en cada línea, con su alícuota, y en el envío. */
export function componentesDeDevolucion(
  venta: Venta,
  lineas: readonly { importe: number; alicuota: number }[],
  importeEnvio: number,
): ComponentesDeNota {
  const partes = [...lineas, ...(importeEnvio > 0 ? [{ importe: importeEnvio, alicuota: alicuotaDeEnvio(venta) }] : [])];
  const importeTotal = partes.reduce((total, parte) => total + parte.importe, 0);
  const importeIva = partes.reduce((total, parte) => total + ivaContenidoEnCentavos(parte.importe, parte.alicuota), 0);
  // Como en el comprobante original: el importe exento es el de las líneas con alícuota 0
  const importeExento = lineas.reduce((total, linea) => total + (linea.alicuota === 0 ? linea.importe : 0), 0);
  return { importeNeto: importeTotal - importeIva - importeExento, importeExento, importeIva, importeTotal };
}
