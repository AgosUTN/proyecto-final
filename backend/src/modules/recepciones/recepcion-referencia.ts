import { z } from 'zod';
import type { RecepcionMercaderia } from './recepcion-mercaderia.entity';

/** Recepción como la nombran los documentos asociados con ella: la orden y la factura. */
export const recepcionReferenciaDto = z
  .object({
    id: z.number().int(),
    numeroRemito: z.string(),
    /** Día de la recepción (`2026-12-12`). */
    fechaRecepcion: z.iso.date(),
  })
  .meta({ id: 'RecepcionReferencia' });
export type RecepcionReferenciaDto = z.infer<typeof recepcionReferenciaDto>;

export function referenciaDeRecepcion(r: RecepcionMercaderia): RecepcionReferenciaDto {
  return { id: r.id, numeroRemito: r.numeroRemitoProveedor, fechaRecepcion: r.fechaRecepcion };
}
