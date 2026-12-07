import { components } from '@core/http/generated/api';

/** Variante con su stock y el precio vigente de su producto (contrato: `StockFila`). */
type Variante = components['schemas']['StockFila'];

/** Límites de una línea, los mismos que valida la API. */
export const CANTIDAD_MAXIMA = 100_000;
export const PRECIO_MAXIMO = 9_999_999_999.99;

/** Línea de la venta en curso (ticket del mostrador o venta mayorista). Los importes, en pesos. */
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
  envio: number;
  total: number;
}

export function atributosDe(variante: Pick<Variante, 'color' | 'material' | 'tamanio'>): string {
  return [variante.color, variante.material, variante.tamanio].filter(Boolean).join(' · ');
}

/** Indica si el valor tiene, como máximo, dos decimales. */
export function conDosDecimales(valor: number): boolean {
  return Math.abs(Math.round(valor * 100) - valor * 100) < 1e-6;
}

/**
 * Agrega una unidad de la variante: suma a su línea si ya está en la venta o crea una nueva con el precio vigente.
 * Devuelve `null` si el producto no tiene un precio vigente y no puede venderse.
 */
export function agregarVariante(
  lineas: readonly LineaTicket[],
  variante: Variante,
): LineaTicket[] | null {
  const precio = variante.precioVigente;
  if (precio === null) return null;
  if (lineas.some((l) => l.varianteId === variante.varianteId)) {
    return lineas.map((l) =>
      l.varianteId === variante.varianteId
        ? { ...l, cantidad: l.cantidad + 1, disponible: variante.disponible }
        : l,
    );
  }
  return [
    ...lineas,
    {
      varianteId: variante.varianteId,
      producto: variante.producto,
      codigoSku: variante.codigoSku,
      atributos: atributosDe(variante),
      disponible: variante.disponible,
      precioLista: precio,
      precioUnitario: precio,
      cantidad: 1,
      descuento: 0,
    },
  ];
}

const aCentavos = (pesos: number) => Math.round(pesos * 100);
const aPesos = (centavos: number) => centavos / 100;
const centesimas = (porcentaje: number) => BigInt(Math.round(porcentaje * 100));

/** División de enteros con redondeo al más cercano; el medio redondea hacia arriba, como en la API. */
function dividir(numerador: bigint, denominador: bigint): number {
  return Number((numerador * 2n + denominador) / (denominador * 2n));
}

/**
 * Importes de la venta con el mismo cálculo que la API (RNS-VENTA-11/13/14): descuento e IVA por línea, redondeados al
 * centavo. Los descuentos no alcanzan al envío, que lleva la alícuota general. Con precios netos, el IVA se suma al
 * total; con precios que lo incluyen, se informa y no se suma. Son una vista previa: los importes de la venta los fija
 * la API al registrarla.
 */
export function calcularTicket(
  lineas: readonly LineaTicket[],
  reglas: ReglasDeCalculo | null,
  totalEnvio = 0,
): TotalesTicket {
  const alicuota = centesimas(reglas?.alicuotaIvaGeneral ?? 0);
  const incluyenIva = reglas?.preciosIncluyenIva ?? true;
  let bruto = 0;
  let descuentos = 0;
  let iva = 0;
  const ivaDe = (importe: number) =>
    dividir(BigInt(importe) * alicuota, incluyenIva ? 10_000n + alicuota : 10_000n);
  const subtotales = lineas.map((linea) => {
    const brutoLinea = aCentavos(linea.precioUnitario) * linea.cantidad;
    const descuento = dividir(BigInt(brutoLinea) * centesimas(linea.descuento), 10_000n);
    const subtotal = brutoLinea - descuento;
    bruto += brutoLinea;
    descuentos += descuento;
    iva += ivaDe(subtotal);
    return aPesos(subtotal);
  });
  const envio = aCentavos(totalEnvio);
  iva += ivaDe(envio);
  const total = bruto - descuentos + envio + (incluyenIva ? 0 : iva);
  return {
    subtotales,
    productos: lineas.length,
    unidades: lineas.reduce((suma, linea) => suma + linea.cantidad, 0),
    bruto: aPesos(bruto),
    descuentos: aPesos(descuentos),
    iva: aPesos(iva),
    envio: aPesos(envio),
    total: aPesos(total),
  };
}
