import { z } from 'zod';
import { esquemaPagina } from '../../shared/http/paginacion';

/** Períodos de análisis de CUU8.1, en días. */
export const PERIODOS_SIN_ROTACION = [30, 60, 90] as const;

export const sinRotacionPaginaSchema = esquemaPagina({
  ordenables: ['diasSinVenta', 'valorInmovilizado', 'producto'],
  filtros: {
    /** Días sin ventas a partir de los cuales una variante se considera sin rotación (CUU8.1). */
    periodo: z.coerce
      .number()
      .int()
      .refine((dias) => (PERIODOS_SIN_ROTACION as readonly number[]).includes(dias))
      .default(30),
    categoriaId: z.coerce.number().int().positive().optional(),
  },
}).extend({ direccion: z.enum(['asc', 'desc']).default('desc') });
export type SinRotacionPaginaDto = z.infer<typeof sinRotacionPaginaSchema>;
