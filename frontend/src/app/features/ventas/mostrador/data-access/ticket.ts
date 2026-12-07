import { VarianteDto } from './models/mostrador.dto';

/** Línea del ticket en curso. Los importes, en pesos. */
export interface LineaTicket {
  varianteId: number;
  producto: string;
  codigoSku: string;
  /** Color, material y tamaño de la variante, en un texto. */
  atributos: string;
  /** Stock disponible al agregar la línea. El control definitivo lo hace la API al registrar la venta. */
  disponible: number;
  /** Precio vigente del producto. */
  precioLista: number;
  /** Precio por unidad de esta venta: el de lista o uno puntual (RNS-ROL-01). */
  precioUnitario: number;
  cantidad: number;
  /** Porcentaje de descuento, de 0 a 100. */
  descuento: number;
}

/** Reglas fiscales que definen los importes de la venta (decisiones de implementación, VENTA). */
export interface ReglasDeCalculo {
  alicuotaIvaGeneral: number;
  preciosIncluyenIva: boolean;
}

/** Importes del ticket, en pesos. */
export interface TotalesTicket {
  /** Subtotal de cada línea, en el orden del ticket. */
  subtotales: number[];
  productos: number;
  unidades: number;
  bruto: number;
  descuentos: number;
  iva: number;
  total: number;
}

export function atributosDe(variante: Pick<VarianteDto, 'color' | 'material' | 'tamanio'>): string {
  return [variante.color, variante.material, variante.tamanio].filter(Boolean).join(' · ');
}

const aCentavos = (pesos: number) => Math.round(pesos * 100);
const aPesos = (centavos: number) => centavos / 100;
const centesimas = (porcentaje: number) => BigInt(Math.round(porcentaje * 100));

/** División de enteros con redondeo al más cercano; el medio redondea hacia arriba, como en la API. */
function dividir(numerador: bigint, denominador: bigint): number {
  return Number((numerador * 2n + denominador) / (denominador * 2n));
}

/**
 * Importes del ticket con el mismo cálculo que la API (RNS-VENTA-11/13/14): descuento e IVA por línea, redondeados al
 * centavo. Con precios netos, el IVA se suma al total; con precios que lo incluyen, se informa y no se suma. Son una
 * vista previa: los importes de la venta los fija la API al registrarla.
 */
export function calcularTicket(
  lineas: readonly LineaTicket[],
  reglas: ReglasDeCalculo | null,
): TotalesTicket {
  const alicuota = centesimas(reglas?.alicuotaIvaGeneral ?? 0);
  const incluyenIva = reglas?.preciosIncluyenIva ?? true;
  let bruto = 0;
  let descuentos = 0;
  let iva = 0;
  const subtotales = lineas.map((linea) => {
    const brutoLinea = aCentavos(linea.precioUnitario) * linea.cantidad;
    const descuento = dividir(BigInt(brutoLinea) * centesimas(linea.descuento), 10_000n);
    const subtotal = brutoLinea - descuento;
    bruto += brutoLinea;
    descuentos += descuento;
    iva += dividir(BigInt(subtotal) * alicuota, incluyenIva ? 10_000n + alicuota : 10_000n);
    return aPesos(subtotal);
  });
  const total = bruto - descuentos + (incluyenIva ? 0 : iva);
  return {
    subtotales,
    productos: lineas.length,
    unidades: lineas.reduce((suma, linea) => suma + linea.cantidad, 0),
    bruto: aPesos(bruto),
    descuentos: aPesos(descuentos),
    iva: aPesos(iva),
    total: aPesos(total),
  };
}
