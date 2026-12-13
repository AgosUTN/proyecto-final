import { em } from '../../shared/db/orm';
import { TipoProducto } from '../productos/producto.entity';
import { toleranciasEfectivas, type ToleranciasDeProducto } from '../productos/productos.tolerancias';
import { consumosDeRemitos } from '../recepciones/recepciones.consumo';
import { toleranciasCompraService } from '../tolerancias-compra/tolerancias-compra.service';
import { LineaOrdenCompra } from './linea-orden-compra.entity';
import { EstadoOrdenCompra } from './orden-compra.entity';

/**
 * Cantidades derivadas de las líneas de orden de compra (decisiones de implementación, ORDEN_COMPRA). Es el único lugar
 * que las calcula: el detalle de la orden, la cantidad pendiente del stock, la recepción y, cuando exista, la factura
 * del proveedor.
 */

/** Estados en los que la orden espera mercadería o facturas: solo en ellos una línea tiene cantidad pendiente. */
export const ESTADOS_CON_PENDIENTE: readonly EstadoOrdenCompra[] = [
  EstadoOrdenCompra.ENVIADA,
  EstadoOrdenCompra.PARCIALMENTE_RECIBIDA,
];

export interface CantidadesLinea {
  solicitada: number;
  /** Unidades conformes o aceptadas de las recepciones registradas. */
  recibida: number;
  /** Suma de las cantidades de los remitos y las facturas que consumieron la línea. */
  consumida: number;
  /** Facturas menos notas de crédito. */
  facturada: number;
  /** Lo que falta recibir (bien) o facturar (servicio) mientras la orden lo espera. */
  pendiente: number;
}

/** Línea con su orden y el producto de su variante cargados. */
type LineaConContexto = Pick<LineaOrdenCompra, 'id' | 'cantidadSolicitada' | 'cantidadRecibidaTotal'> & {
  orden: { estado: EstadoOrdenCompra };
  variante: { producto: { tipo: TipoProducto } };
};

interface Consumos {
  consumida: number;
  facturada: number;
}

/**
 * Cantidad consumida y facturada de cada línea, con una consulta por lote. La consumida suma lo que tomaron los remitos
 * (`recepciones.consumo.ts`); las facturas del proveedor la completan cuando se incorporen, junto con la facturada.
 */
async function consumosDeLineas(lineaIds: number[]): Promise<Map<number, Consumos>> {
  const remitos = await consumosDeRemitos(lineaIds);
  return new Map([...remitos].map(([id, consumida]) => [id, { consumida, facturada: 0 }]));
}

/**
 * Cantidad pendiente de una línea: en una orden ENVIADA o PARCIALMENTE_RECIBIDA, la solicitada menos la recibida en un
 * bien y menos la facturada en un servicio, nunca menor que 0. En los demás estados es 0: la orden cancelada o
 * completada no espera nada, y la cerrada con faltante deja de esperar lo no recibido (RNS-OC-07).
 */
function pendienteDeLinea(linea: LineaConContexto, consumos: Consumos): number {
  if (!ESTADOS_CON_PENDIENTE.includes(linea.orden.estado)) return 0;
  const cubierta =
    linea.variante.producto.tipo === TipoProducto.SERVICIO ? consumos.facturada : linea.cantidadRecibidaTotal;
  return Math.max(linea.cantidadSolicitada - cubierta, 0);
}

/** Cantidades de cada línea, con una consulta por lote. Requiere `orden` y `variante.producto` cargados. */
export async function cantidadesDeLineas<L extends LineaConContexto>(
  lineas: readonly L[],
): Promise<Map<L, CantidadesLinea>> {
  const consumos = await consumosDeLineas(lineas.map((linea) => linea.id));
  return new Map(
    lineas.map((linea) => {
      const propios = consumos.get(linea.id) ?? { consumida: 0, facturada: 0 };
      return [
        linea,
        {
          solicitada: linea.cantidadSolicitada,
          recibida: linea.cantidadRecibidaTotal,
          consumida: propios.consumida,
          facturada: propios.facturada,
          pendiente: pendienteDeLinea(linea, propios),
        },
      ];
    }),
  );
}

/** Lo que admite una línea de orden según la tolerancia de cantidad y lo que todavía puede consumirse. */
export interface CapacidadLinea extends CantidadesLinea {
  /** Tolerancia de cantidad que rige para el producto (TOLERANCIA_COMPRA), en porcentaje. */
  toleranciaPorcentaje: number;
  /** Cantidad máxima de la línea: la solicitada más la tolerancia, redondeada hacia abajo. */
  maxima: number;
  /** Lo que un documento nuevo puede consumir: la máxima menos la consumida; 0 si la orden ya no lo espera. */
  porConsumir: number;
  /** Lo que falta consumir sin contar la tolerancia: la solicitada menos la consumida. Precarga la recepción. */
  pendienteDeConsumir: number;
}

/**
 * Cantidad máxima de una línea según la tolerancia de cantidad (decisiones de implementación, TOLERANCIA_COMPRA):
 * `cantidad_solicitada` × (1 + tolerancia / 100), redondeada hacia abajo. Se calcula en enteros, en centésimos de
 * porcentaje, para que la tolerancia con dos decimales no pase por punto flotante.
 */
export function cantidadMaxima(solicitada: number, toleranciaPorcentaje: number): number {
  return Math.floor((solicitada * (10_000 + Math.round(toleranciaPorcentaje * 100))) / 10_000);
}

/**
 * Cantidades de cada línea con lo que admite su tolerancia de cantidad. Requiere `orden` y `variante.producto` cargados.
 * Consulta además las tolerancias generales.
 */
export async function capacidadesDeLineas<L extends LineaConContexto & { variante: { producto: ToleranciasDeProducto } }>(
  lineas: readonly L[],
): Promise<Map<L, CapacidadLinea>> {
  const base = await toleranciasCompraService.obtener();
  const cantidades = await cantidadesDeLineas(lineas);
  return new Map(
    lineas.map((linea) => {
      const propias = cantidades.get(linea)!;
      const toleranciaPorcentaje = toleranciasEfectivas(linea.variante.producto, base).cantidad;
      const maxima = cantidadMaxima(linea.cantidadSolicitada, toleranciaPorcentaje);
      const espera = ESTADOS_CON_PENDIENTE.includes(linea.orden.estado);
      return [
        linea,
        {
          ...propias,
          toleranciaPorcentaje,
          maxima,
          porConsumir: espera ? Math.max(maxima - propias.consumida, 0) : 0,
          pendienteDeConsumir: espera ? Math.max(linea.cantidadSolicitada - propias.consumida, 0) : 0,
        },
      ];
    }),
  );
}

/**
 * Cantidad pendiente de cada variante de bien (RNS-MOV-07; decisiones de implementación, STOCK_DISPONIBLE): la suma de
 * la pendiente de sus líneas en órdenes ENVIADA o PARCIALMENTE_RECIBIDA. Los servicios no tienen stock y no figuran.
 * Una sola consulta para todas las variantes; las que no tienen nada pendiente no figuran en el resultado.
 */
export async function cantidadesPendientesPorVariante(varianteIds: number[]): Promise<Map<number, number>> {
  const pendientes = new Map<number, number>();
  if (varianteIds.length === 0) return pendientes;
  const lineas = await em().find(
    LineaOrdenCompra,
    {
      variante: { id: { $in: varianteIds }, producto: { tipo: TipoProducto.BIEN } },
      orden: { estado: { $in: [...ESTADOS_CON_PENDIENTE] } },
    },
    { populate: ['orden', 'variante.producto'] },
  );
  for (const [linea, cantidades] of await cantidadesDeLineas(lineas)) {
    if (cantidades.pendiente === 0) continue;
    pendientes.set(linea.variante.id, (pendientes.get(linea.variante.id) ?? 0) + cantidades.pendiente);
  }
  return pendientes;
}
