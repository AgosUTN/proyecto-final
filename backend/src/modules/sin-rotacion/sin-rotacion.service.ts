import { descuentosVigentes, type DescuentoVigente } from '../../shared/db/descuentos';
import { em } from '../../shared/db/orm';
import { MontoType } from '../../shared/dinero';
import { diaEnArgentina, sumarDias } from '../../shared/fecha';
import { escaparLike, type Pagina } from '../../shared/http/paginacion';
import { preciosVigentes } from '../productos/productos.precios';
import { TipoProducto } from '../productos/producto.entity';
import { EstadoVenta } from '../ventas/venta.entity';
import type { SinRotacionPaginaDto } from './sin-rotacion.schemas';

const DIA_EN_MS = 24 * 60 * 60 * 1000;
const MONTO = new MontoType();

/** Días calendario de Argentina entre dos instantes: una venta de ayer a la noche cuenta un día. */
function diasEntre(desde: Date, hasta: Date): number {
  return (Date.parse(diaEnArgentina(hasta)) - Date.parse(diaEnArgentina(desde))) / DIA_EN_MS;
}

/** Variante sin rotación, con los importes en centavos. */
export interface VarianteSinRotacion {
  varianteId: number;
  productoId: number;
  producto: string;
  codigoSku: string;
  color: string | null;
  material: string | null;
  tamanio: string | null;
  categoria: string;
  disponible: number;
  ultimaVenta: Date | null;
  diasSinVenta: number;
  costoVigente: number | null;
  valorInmovilizado: number;
  /** Promoción que rige hoy desde la primera unidad, para no liquidar dos veces; `null` sin precio vigente. */
  descuentoVigente: DescuentoVigente | null;
}

export interface PaginaSinRotacion extends Pagina<VarianteSinRotacion> {
  /** En centavos. */
  valorInmovilizado: number;
  productos: number;
}

interface FilaSql {
  varianteId: number;
  productoId: number;
  producto: string;
  codigoSku: string;
  color: string | null;
  material: string | null;
  tamanio: string | null;
  categoria: string;
  disponible: number | string;
  ultimaVenta: Date | string | null;
  referencia: Date | string;
  costo: string | null;
  valor: string;
}

interface ConsultaConPrecio {
  varianteId: number;
  cantidad: number;
  precioUnitario: number;
}

const centavos = (valor: string | number | null): number | null =>
  valor === null ? null : MONTO.convertToJSValue(valor)!;

/**
 * Variantes candidatas con su última venta, su costo vigente y su valor inmovilizado (decisiones de implementación,
 * STOCK_DISPONIBLE): bienes activos, variantes activas y stock disponible mayor que 0. Una venta cancelada no cuenta
 * como venta. Sin costo vigente, el valor es 0.
 */
const CANDIDATAS = `
  select v.id as varianteId, p.id as productoId, p.nombre as producto, p.codigo_interno as codigoInterno,
         v.codigo_sku as codigoSku, v.color, v.material, v.tamanio, c.id as categoriaId, c.nombre as categoria,
         s.cantidad_disponible as disponible, uv.ultima as ultimaVenta,
         coalesce(uv.ultima, v.fecha_creacion) as referencia, cv.costo,
         cast(s.cantidad_disponible * coalesce(cv.costo, 0) as decimal(14, 2)) as valor
    from producto_variante v
    join producto p on p.id = v.producto_id
    join categoria c on c.id = p.categoria_id
    join stock_disponible s on s.variante_id = v.id
    left join (
      select lv.variante_id, max(ve.fecha_venta) as ultima
        from linea_venta lv
        join venta ve on ve.id = lv.venta_id
       where ve.estado <> ?
       group by lv.variante_id
    ) uv on uv.variante_id = v.id
    left join lateral (
      select pc.valor as costo
        from producto_costo pc
       where pc.producto_id = p.id and pc.fecha_desde <= ?
       order by pc.fecha_desde desc, pc.id desc
       limit 1
    ) cv on true
   where p.tipo = ? and p.activo = 1 and v.activo = 1 and s.cantidad_disponible > 0`;

/** Orden de cada clave de `ordenables`; el desempate por id deja las páginas estables. */
const ORDENES: Record<SinRotacionPaginaDto['orden'], (direccion: 'asc' | 'desc') => string> = {
  // Más días sin venta es una referencia más antigua: el sentido se invierte. A igual antigüedad, el mayor valor primero
  diasSinVenta: (d) => `t.referencia ${d === 'desc' ? 'asc' : 'desc'}, t.valor desc, t.varianteId asc`,
  valorInmovilizado: (d) => `t.valor ${d}, t.varianteId ${d}`,
  producto: (d) => `t.producto ${d}, t.codigoSku ${d}, t.varianteId ${d}`,
};

/** Stock sin rotación (CUU8.1). Lee ventas, productos y stock a través de la base, sin escribir en ellos. */
export const sinRotacionService = {
  async listar(query: SinRotacionPaginaDto, ahora = new Date()): Promise<PaginaSinRotacion> {
    // Sin rotación: la referencia es de un día de Argentina anterior en `periodo` días o más al de hoy
    const limite = new Date(`${sumarDias(diaEnArgentina(ahora), 1 - query.periodo)}T00:00:00-03:00`);
    const condiciones = ['t.referencia < ?'];
    const parametros: unknown[] = [EstadoVenta.CANCELADA, ahora, TipoProducto.BIEN, limite];
    if (query.categoriaId !== undefined) {
      condiciones.push('t.categoriaId = ?');
      parametros.push(query.categoriaId);
    }
    if (query.q) {
      const patron = `%${escaparLike(query.q)}%`;
      condiciones.push('(t.codigoSku like ? or t.producto like ? or t.codigoInterno like ?)');
      parametros.push(patron, patron, patron);
    }
    const desde = `from (${CANDIDATAS}) t where ${condiciones.join(' and ')}`;
    const conexion = em().getConnection();

    const [resumen] = await conexion.execute<
      { total: number | string; productos: number | string; valor: string | null }[]
    >(
      `select count(*) as total, count(distinct t.productoId) as productos,
              cast(coalesce(sum(t.valor), 0) as decimal(14, 2)) as valor ${desde}`,
      parametros,
    );
    const filas = await conexion.execute<FilaSql[]>(
      `select t.* ${desde} order by ${ORDENES[query.orden](query.direccion)} limit ? offset ?`,
      [...parametros, query.tamanio, (query.pagina - 1) * query.tamanio],
    );

    // Descuento de una unidad al precio vigente: el mismo que propone la venta (descuento-vigente)
    const precios = await preciosVigentes([...new Set(filas.map((fila) => Number(fila.productoId)))], ahora);
    const consultas = filas.map((fila) => ({
      varianteId: Number(fila.varianteId),
      cantidad: 1,
      precioUnitario: precios.get(Number(fila.productoId)),
    }));
    const conPrecio = consultas.filter((c): c is ConsultaConPrecio => c.precioUnitario !== undefined);
    const vigentes = new Map(
      (await descuentosVigentes(conPrecio)).map((vigente, indice) => [conPrecio[indice]!.varianteId, vigente]),
    );

    return {
      datos: filas.map((fila) => ({
        varianteId: Number(fila.varianteId),
        productoId: Number(fila.productoId),
        producto: fila.producto,
        codigoSku: fila.codigoSku,
        color: fila.color,
        material: fila.material,
        tamanio: fila.tamanio,
        categoria: fila.categoria,
        disponible: Number(fila.disponible),
        ultimaVenta: fila.ultimaVenta === null ? null : new Date(fila.ultimaVenta),
        diasSinVenta: diasEntre(new Date(fila.referencia), ahora),
        costoVigente: centavos(fila.costo),
        valorInmovilizado: centavos(fila.valor)!,
        descuentoVigente: vigentes.get(Number(fila.varianteId)) ?? null,
      })),
      total: Number(resumen?.total ?? 0),
      pagina: query.pagina,
      tamanio: query.tamanio,
      valorInmovilizado: centavos(resumen?.valor ?? '0.00')!,
      productos: Number(resumen?.productos ?? 0),
    };
  },
};
