import { z } from 'zod';

export const sinRotacionFilaDto = z
  .object({
    varianteId: z.number().int(),
    productoId: z.number().int(),
    producto: z.string(),
    codigoSku: z.string(),
    color: z.string().nullable(),
    material: z.string().nullable(),
    tamanio: z.string().nullable(),
    categoria: z.string(),
    disponible: z.number().int(),
    /** Fecha y hora de la última venta no cancelada de la variante (ISO 8601, UTC); `null` si nunca se vendió. */
    ultimaVenta: z.iso.datetime().nullable(),
    /** Días calendario de Argentina desde la última venta o, si nunca se vendió, desde el alta de la variante. */
    diasSinVenta: z.number().int(),
    /** Costo de compra vigente del producto; nulo si todavía no rige ninguno. */
    costoVigente: z.number().nullable(),
    /** Disponible por el costo vigente; 0 sin costo vigente. */
    valorInmovilizado: z.number(),
  })
  .meta({ id: 'SinRotacionFila' });
export type SinRotacionFilaDto = z.infer<typeof sinRotacionFilaDto>;

/** Página de variantes sin rotación, con el valor inmovilizado de todas las detectadas y no solo de la página. */
export const sinRotacionPaginaDto = z
  .object({
    datos: z.array(sinRotacionFilaDto),
    total: z.number().int(),
    pagina: z.number().int(),
    tamanio: z.number().int(),
    /** Suma del valor inmovilizado de todas las variantes detectadas (CUU8.1, `valor_inmovilizado`). */
    valorInmovilizado: z.number(),
    /** Productos distintos entre las variantes detectadas. */
    productos: z.number().int(),
  })
  .meta({ id: 'SinRotacionPagina' });
