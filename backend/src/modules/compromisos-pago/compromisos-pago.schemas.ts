import { z } from 'zod';
import { esquemaPagina } from '../../shared/http/paginacion';

const MOTIVO_MAXIMO = 500;

/** Día calendario, como `2026-12-12`. */
const dia = z.iso.date().optional();

/**
 * Situación por la que se filtra un compromiso. PENDIENTE, PAGADO y EN_RECLAMO son los estados guardados; VENCIDO y
 * POR_VENCER se infieren y alcanzan a los que no tienen pago, también a los que están en reclamo.
 */
export enum FiltroEstadoCompromiso {
  PENDIENTE = 'PENDIENTE',
  EN_RECLAMO = 'EN_RECLAMO',
  PAGADO = 'PAGADO',
  VENCIDO = 'VENCIDO',
  POR_VENCER = 'POR_VENCER',
}

export const compromisoPagoPaginaSchema = esquemaPagina({
  ordenables: ['vencimiento', 'proveedor', 'monto', 'id'],
  filtros: {
    proveedorId: z.coerce.number().int().positive().optional(),
    estado: z.enum(FiltroEstadoCompromiso).optional(),
    facturaId: z.coerce.number().int().positive().optional(),
    /** Vencen desde este día, inclusive. */
    desde: dia,
    /** Vencen hasta este día, inclusive. */
    hasta: dia,
  },
}).refine((query) => !query.desde || !query.hasta || query.desde <= query.hasta, { path: ['hasta'] });
export type CompromisoPagoPaginaDto = z.infer<typeof compromisoPagoPaginaSchema>;

export const reclamoAltaSchema = z
  .object({ motivo: z.string().trim().min(1).max(MOTIVO_MAXIMO) })
  .strict()
  .meta({ id: 'ReclamoCompromisoAlta' });
export type ReclamoAltaDto = z.infer<typeof reclamoAltaSchema>;
