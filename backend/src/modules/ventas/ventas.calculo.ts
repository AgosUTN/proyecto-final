import { ivaContenidoEnCentavos, porcentajeDeCentavos } from '../../shared/dinero';

/** Datos de una línea para calcular la venta. Los importes van en centavos. */
export interface LineaACalcular {
  cantidad: number;
  precioUnitario: number;
  /** Porcentaje de descuento, de 0 a 100. */
  descuentoAplicado: number;
  /** Porcentaje de IVA de la línea. */
  alicuotaIva: number;
}

export interface LineaCalculada {
  /** Precio por cantidad. */
  bruto: number;
  /** Importe descontado: el porcentaje de la línea sobre su bruto. */
  descuento: number;
  /** Bruto menos descuento (RNS-VENTA-11). */
  subtotal: number;
  /** IVA de la línea: contenido en el subtotal o a sumar, según el modo de precios. */
  iva: number;
}

export interface OpcionesCalculo {
  /** Envío cobrado al cliente, en centavos (RNS-VENTA-12). */
  totalEnvio: number;
  /** Alícuota general de IVA: la que lleva el envío. */
  alicuotaEnvio: number;
  /** Si los precios ya contienen el IVA (decisiones de implementación, VENTA). */
  preciosIncluyenIva: boolean;
}

export interface VentaCalculada {
  lineas: LineaCalculada[];
  totalBruto: number;
  totalDescuentos: number;
  totalImpuestos: number;
  totalEnvio: number;
  totalNeto: number;
}

/** IVA de un importe: el contenido en él si los precios lo incluyen, o el que se le suma si son netos. */
export function ivaDe(centavos: number, alicuota: number, preciosIncluyenIva: boolean): number {
  return preciosIncluyenIva ? ivaContenidoEnCentavos(centavos, alicuota) : porcentajeDeCentavos(centavos, alicuota);
}

/**
 * Importes de una venta (RNS-VENTA-11/13/14; decisiones de implementación, VENTA y LINEA_VENTA). El descuento y el IVA
 * se calculan por línea y se redondean al centavo. Los descuentos no alcanzan al envío, que lleva la alícuota general.
 * Con precios netos, el IVA se suma al total; con precios que lo incluyen, se informa y no se suma.
 */
export function calcularVenta(lineas: readonly LineaACalcular[], opciones: OpcionesCalculo): VentaCalculada {
  const calculadas = lineas.map((linea): LineaCalculada => {
    const bruto = linea.precioUnitario * linea.cantidad;
    const descuento = porcentajeDeCentavos(bruto, linea.descuentoAplicado);
    const subtotal = bruto - descuento;
    return { bruto, descuento, subtotal, iva: ivaDe(subtotal, linea.alicuotaIva, opciones.preciosIncluyenIva) };
  });
  const sumar = (campo: keyof LineaCalculada) => calculadas.reduce((total, linea) => total + linea[campo], 0);

  const totalBruto = sumar('bruto');
  const totalDescuentos = sumar('descuento');
  const totalImpuestos = sumar('iva') + ivaDe(opciones.totalEnvio, opciones.alicuotaEnvio, opciones.preciosIncluyenIva);
  const totalNeto =
    totalBruto - totalDescuentos + opciones.totalEnvio + (opciones.preciosIncluyenIva ? 0 : totalImpuestos);
  return { lineas: calculadas, totalBruto, totalDescuentos, totalImpuestos, totalEnvio: opciones.totalEnvio, totalNeto };
}
