import { z } from 'zod';
import {
  EstadoComprobanteProveedor,
  TipoComprobanteProveedor,
  type ComprobanteProveedor,
} from './comprobante-proveedor.entity';
import { denominacionDe } from './comprobantes-proveedor.denominacion';

/** Comprobante de un proveedor como lo nombran los documentos asociados con él: la orden y el remito. */
export const comprobanteReferenciaDto = z
  .object({
    id: z.number().int(),
    tipo: z.enum(TipoComprobanteProveedor),
    /** «FA-A 0001-00001234». */
    denominacion: z.string(),
    /** Día de emisión (`2026-12-12`). */
    fechaEmision: z.iso.date(),
    estado: z.enum(EstadoComprobanteProveedor),
  })
  .meta({ id: 'ComprobanteProveedorReferencia' });
export type ComprobanteReferenciaDto = z.infer<typeof comprobanteReferenciaDto>;

export function referenciaDeComprobante(c: ComprobanteProveedor): ComprobanteReferenciaDto {
  return {
    id: c.id,
    tipo: c.tipo,
    denominacion: denominacionDe(c),
    fechaEmision: c.fechaEmision,
    estado: c.estado,
  };
}
