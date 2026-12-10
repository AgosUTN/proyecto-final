import { z } from 'zod';
import { esquemaPagina } from '../../shared/http/paginacion';
import { receptorSchema } from '../ventas/ventas.schemas';
import { LetraComprobante, TipoAutorizacion, TipoComprobante } from './comprobante.entity';

/** Mayor cantidad de ventas que se facturan en una misma operación. */
export const VENTAS_POR_LOTE = 50;

/**
 * Factura de una venta. `receptor` reemplaza los datos del comprador que tiene la venta: sirve para facturar, a pedido
 * del cliente, una venta registrada sin sus datos (decisiones de implementación, VENTA).
 */
export const facturaAltaSchema = z
  .object({
    ventaId: z.number().int().positive(),
    receptor: receptorSchema.optional(),
  })
  .strict()
  .meta({ id: 'FacturaAlta' });
export type FacturaAltaDto = z.infer<typeof facturaAltaSchema>;

/** Facturación de varias ventas en una misma operación, cada una con los datos del receptor que ya tiene. */
export const facturaLoteSchema = z
  .object({
    ventaIds: z.array(z.number().int().positive()).min(1).max(VENTAS_POR_LOTE),
  })
  .strict()
  .refine((lote) => new Set(lote.ventaIds).size === lote.ventaIds.length, { path: ['ventaIds'] })
  .meta({ id: 'FacturaLote' });
export type FacturaLoteDto = z.infer<typeof facturaLoteSchema>;

/** Nota de crédito por el saldo de una venta cancelada, emitida de nuevo después de anular la anterior. */
export const notaCancelacionSchema = z
  .object({
    ventaId: z.number().int().positive(),
  })
  .strict()
  .meta({ id: 'NotaCancelacion' });
export type NotaCancelacionDto = z.infer<typeof notaCancelacionSchema>;

/** Instante ISO 8601 con zona horaria: el frontend envía el inicio del día en la zona de Argentina. */
const instante = z.iso.datetime({ offset: true }).pipe(z.coerce.date()).optional();

export const comprobantePaginaSchema = esquemaPagina({
  ordenables: ['fecha', 'numero', 'total', 'id'],
  filtros: {
    tipo: z.enum(TipoComprobante).optional(),
    letra: z.enum(LetraComprobante).optional(),
    tipoAutorizacion: z.enum(TipoAutorizacion).optional(),
    ventaId: z.coerce.number().int().positive().optional(),
    /** Emitidos desde este instante, inclusive. */
    desde: instante,
    /** Emitidos antes de este instante, sin incluirlo. */
    hasta: instante,
  },
})
  // Lo más reciente primero, salvo que se pida otra dirección
  .extend({ direccion: z.enum(['asc', 'desc']).default('desc') })
  .refine((query) => !query.desde || !query.hasta || query.desde < query.hasta, { path: ['hasta'] });
export type ComprobantePaginaDto = z.infer<typeof comprobantePaginaSchema>;
