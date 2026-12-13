import { z } from 'zod';
import { esquemaPagina } from '../../shared/http/paginacion';
import { TipoMovimientoStock } from './movimiento-stock.entity';

/** Nivel de stock de una variante: sin unidades, o con unidades pero con su producto bajo el mínimo. */
export const NIVELES_STOCK = ['BAJO', 'SIN_STOCK'] as const;
export type NivelStockVariante = (typeof NIVELES_STOCK)[number];

/** Límite de unidades de un ajuste, igual que el stock mínimo del producto. */
const CANTIDAD_MAXIMA = 1_000_000;

export const stockPaginaSchema = esquemaPagina({
  ordenables: ['producto', 'sku', 'disponible', 'id'],
  filtros: {
    categoriaId: z.coerce.number().int().positive().optional(),
    /** `SIN_STOCK`: la variante no tiene unidades; `BAJO`: tiene unidades, pero su producto está bajo el mínimo. */
    nivel: z.enum(NIVELES_STOCK).optional(),
    /** Sin el filtro se listan activas e inactivas: los productos nuevos nacen inactivos y ya pueden tener stock. */
    activo: z.stringbool().optional(),
    /** Variantes indicadas, separadas por comas: las de una venta que se edita. */
    varianteIds: z
      .string()
      .trim()
      .regex(/^\d{1,10}(,\d{1,10}){0,99}$/)
      .transform((ids) => [...new Set(ids.split(',').map(Number))])
      .optional(),
  },
});
export type StockPaginaDto = z.infer<typeof stockPaginaSchema>;

/** Instante ISO 8601 con zona horaria, como en la auditoría: el frontend envía el inicio del día en Argentina. */
const instante = z.iso.datetime({ offset: true }).pipe(z.coerce.date()).optional();

export const movimientoPaginaSchema = esquemaPagina({
  ordenables: ['fecha', 'id'],
  filtros: {
    varianteId: z.coerce.number().int().positive().optional(),
    tipo: z.enum(TipoMovimientoStock).optional(),
    usuarioId: z.coerce.number().int().positive().optional(),
    /** Movimientos que originó una venta: su salida y, si se canceló, su reversión (RNS-MOV-08). */
    ventaId: z.coerce.number().int().positive().optional(),
    /** Movimientos desde este instante, inclusive. */
    desde: instante,
    /** Movimientos anteriores a este instante, sin incluirlo. */
    hasta: instante,
  },
})
  // Lo más reciente primero, salvo que se pida otra dirección
  .extend({ direccion: z.enum(['asc', 'desc']).default('desc') })
  .refine((query) => !query.desde || !query.hasta || query.desde < query.hasta, { path: ['hasta'] });
export type MovimientoPaginaDto = z.infer<typeof movimientoPaginaSchema>;

/** Motivo documentado del ajuste (RNS-MOV-03). */
const motivo = z.string().trim().min(1).max(255);

/**
 * Ajuste por diferencia: en el ajuste de inventario, la cantidad a sumar o restar (nunca 0); en la pérdida, las
 * unidades perdidas (positivas), que se descuentan del stock.
 */
const ajustePorDiferencia = z
  .object({
    modo: z.literal('DIFERENCIA'),
    tipo: z.enum([TipoMovimientoStock.AJUSTE_INVENTARIO, TipoMovimientoStock.PERDIDA]),
    cantidad: z.number().int().min(-CANTIDAD_MAXIMA).max(CANTIDAD_MAXIMA),
    motivo,
  })
  .strict()
  .superRefine((ajuste, ctx) => {
    const minimo = ajuste.tipo === TipoMovimientoStock.PERDIDA ? 1 : null;
    if (ajuste.cantidad === 0 || (minimo !== null && ajuste.cantidad < minimo)) {
      ctx.addIssue({ code: 'too_small', origin: 'number', minimum: 1, inclusive: true, path: ['cantidad'], input: ajuste.cantidad });
    }
  });

/** Ajuste por conteo: la cantidad contada en el depósito; el sistema calcula la diferencia con el stock registrado. */
const ajustePorConteo = z
  .object({
    modo: z.literal('CONTEO'),
    tipo: z.literal(TipoMovimientoStock.AJUSTE_INVENTARIO),
    cantidad: z.number().int().min(0).max(CANTIDAD_MAXIMA),
    motivo,
  })
  .strict();

export const ajusteStockSchema = z
  .discriminatedUnion('modo', [ajustePorDiferencia, ajustePorConteo])
  .meta({ id: 'AjusteStock' });
export type AjusteStockDto = z.infer<typeof ajusteStockSchema>;
