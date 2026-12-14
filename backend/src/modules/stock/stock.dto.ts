import { z } from 'zod';
import { TipoMovimientoStock } from './movimiento-stock.entity';
import { NIVELES_STOCK } from './stock.schemas';

export const movimientoStockFilaDto = z
  .object({
    id: z.number().int(),
    /** Fecha y hora del movimiento (ISO 8601, UTC). */
    fecha: z.iso.datetime(),
    tipo: z.enum(TipoMovimientoStock),
    /** Positiva o negativa según el tipo (RNS-MOV-06). */
    cantidad: z.number().int(),
    motivo: z.string().nullable(),
    /** Nombre de usuario de quien lo registró; `null` en los movimientos automáticos (RNS-MOV-04). */
    usuario: z.string().nullable(),
    varianteId: z.number().int().nullable(),
    codigoSku: z.string().nullable(),
    producto: z.string().nullable(),
    /** Venta que lo originó, por su salida o por su reversión (RNS-MOV-08); `null` en los demás movimientos. */
    ventaId: z.number().int().nullable(),
    /** Número de esa venta: `V-00412`. */
    venta: z.string().nullable(),
  })
  .meta({ id: 'MovimientoStockFila' });

export const stockFilaDto = z
  .object({
    varianteId: z.number().int(),
    productoId: z.number().int(),
    producto: z.string(),
    codigoSku: z.string(),
    color: z.string().nullable(),
    material: z.string().nullable(),
    tamanio: z.string().nullable(),
    categoria: z.string(),
    /** Activa o inactiva junto con su producto. */
    activo: z.boolean(),
    disponible: z.number().int(),
    /** Derivada de los pedidos (RNS-MOV-07); vale 0 hasta que se implementen. */
    reservada: z.number().int(),
    /**
     * Pedido a proveedores y todavía no recibido (RNS-MOV-07): solicitada menos recibida en las órdenes Enviada o
     * Parcialmente recibida.
     */
    pendiente: z.number().int(),
    /** Unidades en ventas pendientes de pago: incluidas en `disponible`, porque esas ventas no descontaron el stock. */
    pendientePago: z.number().int(),
    /** Suma del stock disponible de todas las variantes del producto. */
    totalProducto: z.number().int(),
    stockMinimoProducto: z.number().int(),
    /** `SIN_STOCK`: sin unidades; `BAJO`: con unidades, pero el total del producto está bajo su mínimo. */
    nivel: z.enum(NIVELES_STOCK).nullable(),
    ultimaActualizacion: z.iso.datetime(),
    /** Precio de venta vigente del producto (CUU1.1, RNS-STK-18); nulo si todavía no rige ninguno. */
    precioVigente: z.number().nullable(),
  })
  .meta({ id: 'StockFila' });

export const stockDetalleDto = stockFilaDto
  .extend({
    /** Los últimos 10 movimientos de la variante, del más reciente al más antiguo. */
    ultimosMovimientos: z.array(movimientoStockFilaDto),
  })
  .meta({ id: 'StockDetalle' });

export const stockResumenDto = z
  .object({
    variantes: z.number().int(),
    productos: z.number().int(),
    /** Variantes sin unidades disponibles. */
    sinStock: z.number().int(),
    /** Variantes con unidades cuyo producto está bajo su stock mínimo. */
    bajoMinimo: z.number().int(),
  })
  .meta({ id: 'StockResumen' });

export type MovimientoStockFilaDto = z.infer<typeof movimientoStockFilaDto>;
export type StockFilaDto = z.infer<typeof stockFilaDto>;
export type StockDetalleDto = z.infer<typeof stockDetalleDto>;
export type StockResumenDto = z.infer<typeof stockResumenDto>;
