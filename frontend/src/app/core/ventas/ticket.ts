import { components } from '@core/http/generated/api';

/** Variante con su stock y el precio vigente de su producto (contrato: `StockFila`). */
type Variante = components['schemas']['StockFila'];

/** Límites de una línea, los mismos que valida la API. */
export const CANTIDAD_MAXIMA = 100_000;
export const PRECIO_MAXIMO = 9_999_999_999.99;

/** Promoción vigente para una variante y una cantidad (contrato: `DescuentoVigente`). */
export type Promocion = NonNullable<components['schemas']['DescuentoVigente']['descuento']>;

/** Línea de la venta en curso (ticket del mostrador o venta mayorista). Los importes, en pesos. */
export interface LineaTicket {
  varianteId: number;
  producto: string;
  codigoSku: string;
  /** Color, material y tamaño de la variante, en un texto. */
  atributos: string;
  /** Stock disponible al agregar la línea. El control definitivo lo hace la API al registrar la venta. */
  disponible: number;
  /** Unidades de la variante en ventas pendientes de pago, que todavía no descontaron el stock. */
  pendientePago: number;
  /** Precio vigente del producto. */
  precioLista: number;
  /** Precio por unidad de esta venta: el de lista o uno puntual (RNS-ROL-01). */
  precioUnitario: number;
  cantidad: number;
  /** Porcentaje de descuento, de 0 a 100: el que se indicó o, sin indicarlo, el de la promoción vigente. */
  descuento: number;
  /** Promoción vigente para la variante y la cantidad de la línea, si la hay. */
  promocion: Promocion | null;
  /** El descuento lo indicó quien registra la venta: reemplaza a la promoción (decisiones, LINEA_VENTA). */
  descuentoIndicado: boolean;
  /** En la edición de una venta, lo que la línea tiene registrado. Sin el dato, la línea es nueva. */
  registrada?: LineaRegistrada;
}

/** Cantidad, precio y descuento con los que una línea está registrada. */
export interface LineaRegistrada {
  cantidad: number;
  precioUnitario: number;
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
        ? {
            ...l,
            cantidad: l.cantidad + 1,
            disponible: variante.disponible,
            pendientePago: variante.pendientePago,
          }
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
      pendientePago: variante.pendientePago,
      precioLista: precio,
      precioUnitario: precio,
      cantidad: 1,
      descuento: 0,
      promocion: null,
      descuentoIndicado: false,
    },
  ];
}

/** Stock de una variante para su venta: «5 disponibles, 2 pendientes de pago». */
export function textoDeStock(stock: Pick<LineaTicket, 'disponible' | 'pendientePago'>): string {
  const disponible = `${stock.disponible} ${stock.disponible === 1 ? 'disponible' : 'disponibles'}`;
  if (stock.pendientePago === 0) return disponible;
  return `${disponible}, ${stock.pendientePago} ${stock.pendientePago === 1 ? 'pendiente' : 'pendientes'} de pago`;
}

/**
 * La cantidad alcanza con el stock disponible, pero no si se cobran las ventas pendientes de pago. Es un aviso: la venta
 * pendiente no reserva unidades (decisiones de implementación, STOCK_DISPONIBLE).
 */
export function usaPendientes(
  linea: Pick<LineaTicket, 'cantidad' | 'disponible' | 'pendientePago'>,
): boolean {
  return (
    linea.pendientePago > 0 &&
    linea.cantidad <= linea.disponible &&
    linea.cantidad > linea.disponible - linea.pendientePago
  );
}

export const AVISO_PENDIENTES = 'La cantidad incluye unidades de ventas pendientes de pago.';

/** Precio que se envía a la API: el puntual o, si la línea conserva el de lista, ninguno. */
export function precioPuntualDe(linea: LineaTicket): number | null {
  return linea.precioUnitario === linea.precioLista ? null : linea.precioUnitario;
}

/** Descuento que se envía a la API: el indicado o, para que rija la promoción vigente, ninguno. */
export function descuentoIndicadoDe(linea: LineaTicket): number | null {
  return linea.descuentoIndicado ? linea.descuento : null;
}

/**
 * Lleva a la línea la promoción que informó la API para una cantidad y un precio. Si la línea cambió mientras tanto, la
 * respuesta se descarta. La promoción define el descuento de la línea salvo que se haya indicado otro.
 */
export function aplicarPromocion(
  lineas: readonly LineaTicket[],
  consulta: { varianteId: number; cantidad: number; precioUnitario: number },
  promocion: Promocion | null,
): LineaTicket[] {
  return lineas.map((linea) => {
    if (
      linea.varianteId !== consulta.varianteId ||
      linea.cantidad !== consulta.cantidad ||
      linea.precioUnitario !== consulta.precioUnitario
    ) {
      return linea;
    }
    return {
      ...linea,
      promocion,
      descuento: linea.descuentoIndicado ? linea.descuento : (promocion?.porcentaje ?? 0),
    };
  });
}

/**
 * Indica el descuento de una línea, que reemplaza a su promoción. Con `null`, vuelve a regir la promoción o, en una
 * línea ya registrada, el descuento con el que se registró.
 */
export function indicarDescuento(
  lineas: readonly LineaTicket[],
  varianteId: number,
  descuento: number | null,
): LineaTicket[] {
  return lineas.map((linea) => {
    if (linea.varianteId !== varianteId) return linea;
    if (descuento === null && linea.registrada) {
      return { ...linea, descuento: linea.registrada.descuento };
    }
    return descuento === null
      ? { ...linea, descuentoIndicado: false, descuento: linea.promocion?.porcentaje ?? 0 }
      : { ...linea, descuentoIndicado: true, descuento };
  });
}

/** Texto de la promoción de una línea: la que rige o la que reemplazó el descuento indicado. */
export function textoDePromocion(linea: LineaTicket): string | null {
  const promocion = linea.promocion;
  if (!promocion) return null;
  const porcentaje = promocion.porcentaje.toLocaleString('es-AR', { maximumFractionDigits: 2 });
  return linea.descuentoIndicado
    ? `Promoción «${promocion.nombre}» de ${porcentaje} % reemplazada por el descuento indicado`
    : `Promoción «${promocion.nombre}» de ${porcentaje} %`;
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
