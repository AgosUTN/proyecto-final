import { z } from 'zod';
import { esquemaPagina } from '../../shared/http/paginacion';

export const reciboPaginaSchema = esquemaPagina({
  ordenables: ['fecha', 'id'],
  filtros: {
    clienteMayoristaId: z.coerce.number().int().positive().optional(),
    ventaId: z.coerce.number().int().positive().optional(),
  },
})
  // Lo más reciente primero, salvo que se pida otra dirección
  .extend({ direccion: z.enum(['asc', 'desc']).default('desc') });
export type ReciboPaginaDto = z.infer<typeof reciboPaginaSchema>;
