import { centavosAMonto } from '../../shared/dinero';
import { numeroDeVenta } from '../ventas/numero-venta';
import type { MovimientoStock } from './movimiento-stock.entity';
import type { MovimientoStockFilaDto, StockDetalleDto, StockFilaDto } from './stock.dto';
import type { NivelStockVariante } from './stock.schemas';
import type { DetalleStock, VarianteConTotal } from './stock.service';

/**
 * Sin unidades, `SIN_STOCK`; con unidades y el total del producto bajo su mínimo, `BAJO` (decisiones de implementación,
 * STOCK_DISPONIBLE).
 */
function nivel(disponible: number, totalProducto: number, stockMinimo: number): NivelStockVariante | null {
  if (disponible === 0) return 'SIN_STOCK';
  return totalProducto < stockMinimo ? 'BAJO' : null;
}

/**
 * Requiere `variante` y `variante.producto` cargados (puede ser nula en movimientos de ventas futuras), `usuario` y
 * `lineaVenta`.
 */
export const MovimientoStockMapper = {
  fila: (m: MovimientoStock): MovimientoStockFilaDto => ({
    id: m.id,
    fecha: m.fechaMovimiento.toISOString(),
    tipo: m.tipo,
    cantidad: m.cantidad,
    motivo: m.motivo ?? null,
    usuario: m.usuario?.nombreUsuario ?? null,
    varianteId: m.variante?.id ?? null,
    codigoSku: m.variante?.codigoSku ?? null,
    producto: m.variante?.producto.nombre ?? null,
    ventaId: m.lineaVenta?.venta.id ?? null,
    venta: m.lineaVenta ? numeroDeVenta(m.lineaVenta.venta.id) : null,
  }),
};

/** Requiere `producto`, `producto.categoria` y `stock` cargados en la variante. */
export const StockMapper = {
  fila: ({
    variante: v,
    totalProducto,
    precioVigente,
    pendiente,
    reservada,
    pendientePago,
  }: VarianteConTotal): StockFilaDto => {
    const disponible = v.stock?.cantidadDisponible ?? 0;
    return {
      varianteId: v.id,
      productoId: v.producto.id,
      producto: v.producto.nombre,
      codigoSku: v.codigoSku,
      color: v.color ?? null,
      material: v.material ?? null,
      tamanio: v.tamanio ?? null,
      categoria: v.producto.categoria.nombre,
      activo: v.activo,
      disponible,
      reservada,
      pendiente,
      pendientePago,
      totalProducto,
      stockMinimoProducto: v.producto.stockMinimo,
      nivel: nivel(disponible, totalProducto, v.producto.stockMinimo),
      ultimaActualizacion: (v.stock?.ultimaActualizacion ?? v.fechaCreacion).toISOString(),
      precioVigente: precioVigente === null ? null : centavosAMonto(precioVigente),
    };
  },

  detalle: (d: DetalleStock): StockDetalleDto => ({
    ...StockMapper.fila(d),
    ultimosMovimientos: d.ultimosMovimientos.map(MovimientoStockMapper.fila),
  }),
};
