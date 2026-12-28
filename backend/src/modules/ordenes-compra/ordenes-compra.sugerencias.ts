import { em } from '../../shared/db/orm';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { TipoProducto } from '../productos/producto.entity';
import { costosVigentes } from '../productos/productos.precios';
import { Proveedor } from '../proveedores/proveedor.entity';
import { EstadoVenta } from '../ventas/venta.entity';
import { cantidadesPendientesPorVariante } from './ordenes-compra.cantidades';

/**
 * Sugerencia de reposición por reglas (CUU5.1; decisiones de implementación, ORDEN_COMPRA). No se guarda: precarga el
 * formulario de una orden nueva. Las consultas agrupan por variante; ninguna se repite por fila.
 */

/** Días de ventas que definen la demanda diaria. */
export const DIAS_HISTORIAL = 90;
/** Días de venta que cubre la cantidad sugerida, además del plazo de entrega del proveedor. */
export const DIAS_COBERTURA = 30;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

/** Variante bajo el stock mínimo, con lo que hace falta para calcular su cantidad sugerida. */
export interface VarianteBajoMinimo {
  variante: ProductoVariante;
  disponible: number;
  pendiente: number;
  stockMinimo: number;
}

/** Variante sugerida para un proveedor. */
export interface SugerenciaReposicion extends VarianteBajoMinimo {
  /** Unidades vendidas en los últimos 90 días, en ventas no canceladas de todos los canales. */
  vendidas: number;
  cantidadSugerida: number;
  /** Costo vigente del producto, en centavos; `null` si todavía no rige ninguno. */
  costoVigente: number | null;
  /** Sin ventas en los 90 días: la cantidad solo repone el stock mínimo. */
  bajaConfianza: boolean;
}

/** Proveedor activo con la cantidad de variantes que se le sugiere pedir. */
export interface ProveedorConSugerencias {
  proveedor: Proveedor;
  variantes: number;
}

/**
 * Cantidad sugerida: el stock mínimo más la demanda de 30 días y del plazo de entrega, menos lo disponible y lo
 * pendiente, con un mínimo de 1. Sin ventas, la demanda es 0 y solo se repone lo que falta para el mínimo.
 */
export function cantidadSugerida(
  datos: Pick<VarianteBajoMinimo, 'disponible' | 'pendiente' | 'stockMinimo'>,
  vendidas: number,
  plazoEntregaDias: number,
): number {
  // ⌈vendidas / 90 × (plazo + 30)⌉ con enteros, sin redondeos de coma flotante
  const demanda = Math.ceil((vendidas * (plazoEntregaDias + DIAS_COBERTURA)) / DIAS_HISTORIAL);
  return Math.max(datos.stockMinimo + demanda - (datos.disponible + datos.pendiente), 1);
}

/**
 * Variantes de bienes activas, de productos activos con al menos un proveedor activo (o con `proveedorId`, si se
 * indica), cuyo disponible más lo pendiente de recibir es menor que el stock mínimo de su producto. Una consulta para
 * las candidatas y otra para lo pendiente de todas. Cargan el producto con sus proveedores, ordenadas por producto y SKU.
 */
async function variantesBajoMinimo(proveedorId?: number): Promise<VarianteBajoMinimo[]> {
  const proveedores = proveedorId === undefined ? { activo: true } : { id: proveedorId, activo: true };
  const candidatas = await em().find(
    ProductoVariante,
    {
      activo: true,
      producto: { activo: true, tipo: TipoProducto.BIEN, proveedores },
    },
    {
      populate: ['producto', 'producto.proveedores', 'stock'],
      orderBy: [{ producto: { nombre: 'asc' } }, { codigoSku: 'asc' }],
    },
  );
  const pendientes = await cantidadesPendientesPorVariante(candidatas.map((variante) => variante.id));
  return candidatas
    .map((variante) => ({
      variante,
      disponible: variante.stock?.cantidadDisponible ?? 0,
      pendiente: pendientes.get(variante.id) ?? 0,
      stockMinimo: variante.producto.stockMinimo,
    }))
    .filter((datos) => datos.disponible + datos.pendiente < datos.stockMinimo);
}

/**
 * Unidades vendidas de cada variante desde `desde`, en las líneas de las ventas no canceladas de todos los canales. Una
 * sola consulta agrupada; las variantes sin ventas no figuran.
 */
async function unidadesVendidas(varianteIds: number[], desde: Date): Promise<Map<number, number>> {
  if (varianteIds.length === 0) return new Map();
  // Las fechas se guardan en UTC (convenciones, sección 7.1)
  const limite = desde.toISOString().slice(0, 19).replace('T', ' ');
  const filas: { id: number; unidades: number | string }[] = await em()
    .getConnection()
    .execute(
      `select l.variante_id as id, sum(l.cantidad) as unidades
       from linea_venta l
       join venta v on v.id = l.venta_id
      where l.variante_id in (${varianteIds.map(() => '?').join(', ')})
        and v.estado <> ?
        and v.fecha_venta >= ?
      group by l.variante_id`,
      [...varianteIds, EstadoVenta.CANCELADA, limite],
    );
  return new Map(filas.map((fila) => [Number(fila.id), Number(fila.unidades)]));
}

/** Variantes que se sugiere pedir al proveedor, con su cantidad calculada con el plazo de entrega del proveedor. */
export async function sugerenciasDeProveedor(
  proveedor: Proveedor,
  ahora = new Date(),
): Promise<SugerenciaReposicion[]> {
  if (!proveedor.activo) return [];
  const bajoMinimo = await variantesBajoMinimo(proveedor.id);
  const vendidas = await unidadesVendidas(
    bajoMinimo.map((datos) => datos.variante.id),
    new Date(ahora.getTime() - DIAS_HISTORIAL * MS_POR_DIA),
  );
  const costos = await costosVigentes([...new Set(bajoMinimo.map((datos) => datos.variante.producto.id))], ahora);
  return bajoMinimo.map((datos) => {
    const unidades = vendidas.get(datos.variante.id) ?? 0;
    return {
      ...datos,
      vendidas: unidades,
      cantidadSugerida: cantidadSugerida(datos, unidades, proveedor.plazoEntregaDias),
      costoVigente: costos.get(datos.variante.producto.id) ?? null,
      bajaConfianza: unidades === 0,
    };
  });
}

/**
 * Proveedores activos con al menos una variante sugerida, con su cantidad, ordenados por razón social. Una variante
 * cuenta para cada uno de los proveedores activos de su producto.
 */
export async function proveedoresConSugerencias(): Promise<ProveedorConSugerencias[]> {
  const conteo = new Map<number, ProveedorConSugerencias>();
  for (const { variante } of await variantesBajoMinimo()) {
    for (const proveedor of variante.producto.proveedores.getItems()) {
      if (!proveedor.activo) continue;
      const actual = conteo.get(proveedor.id) ?? { proveedor, variantes: 0 };
      actual.variantes += 1;
      conteo.set(proveedor.id, actual);
    }
  }
  return [...conteo.values()].sort((a, b) => a.proveedor.razonSocial.localeCompare(b.proveedor.razonSocial, 'es'));
}
