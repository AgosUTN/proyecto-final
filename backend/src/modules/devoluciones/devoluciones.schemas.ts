import { z } from 'zod';
import { esquemaPagina } from '../../shared/http/paginacion';
import { EstadoDevolucion, MetodoDevolucion, MotivoDevolucion } from './devolucion.entity';

/** Líneas que admite una solicitud. */
export const LINEAS_POR_SOLICITUD = 100;
const CANTIDAD_MAXIMA = 99_999;

/** Texto opcional: vacío, nulo o ausente se guarda como nulo. */
const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .nullish()
    .transform((valor) => valor || null);

/** Métodos que se ofrecen (decisiones de implementación, DEVOLUCIÓN). */
export const METODOS_OFRECIDOS = [
  MetodoDevolucion.DINERO_EFECTIVO,
  MetodoDevolucion.TRANSFERENCIA_BANCARIA,
  MetodoDevolucion.REINTEGRO_PROCESADOR,
  MetodoDevolucion.TIENDA_ONLINE,
] as const;

/**
 * Solicitud de devolución (CUU10.1): una devolución por línea, cada una con su cantidad y su motivo. Una línea no se
 * repite.
 */
export const solicitudSchema = z
  .object({
    ventaId: z.number().int().positive(),
    lineas: z
      .array(
        z
          .object({
            lineaVentaId: z.number().int().positive(),
            cantidad: z.number().int().min(1).max(CANTIDAD_MAXIMA),
            motivo: z.enum(MotivoDevolucion),
          })
          .strict(),
      )
      .min(1)
      .max(LINEAS_POR_SOLICITUD)
      .refine((lineas) => new Set(lineas.map((l) => l.lineaVentaId)).size === lineas.length, {
        message: 'Una línea no puede repetirse.',
      }),
  })
  .strict()
  .meta({ id: 'SolicitudDevolucion' });
export type SolicitudDto = z.infer<typeof solicitudSchema>;

/** Evaluación (CUU10.4). Sin `reembolsaEnvio`, rige el propuesto (RNS-DEV-09). Las observaciones, al rechazar. */
export const evaluacionSchema = z
  .object({
    devolucionAprobada: z.boolean(),
    reembolsaEnvio: z.boolean().optional(),
    observaciones: textoOpcional(500),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (!d.devolucionAprobada && !d.observaciones) {
      ctx.addIssue({
        code: 'invalid_type',
        expected: 'string',
        path: ['observaciones'],
        input: null,
        message: 'Las observaciones son obligatorias al rechazar (RNS-EVAL-03).',
      });
    }
  })
  .meta({ id: 'EvaluacionDevolucion' });
export type EvaluacionDto = z.infer<typeof evaluacionSchema>;

/** Recepción (CUU10.2). Las observaciones son obligatorias si la mercadería no es apta. */
export const recepcionSchema = z
  .object({
    aptoReingreso: z.boolean(),
    observaciones: textoOpcional(500),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (!d.aptoReingreso && !d.observaciones) {
      ctx.addIssue({
        code: 'invalid_type',
        expected: 'string',
        path: ['observaciones'],
        input: null,
        message: 'Las observaciones son obligatorias si la mercadería no es apta.',
      });
    }
  })
  .meta({ id: 'RecepcionDevolucion' });
export type RecepcionDto = z.infer<typeof recepcionSchema>;

/** Rechazo en la recepción (CUU10.2, camino 1.a): con observaciones. */
export const rechazoRecepcionSchema = z
  .object({ observaciones: z.string().trim().min(1).max(500) })
  .strict()
  .meta({ id: 'RechazoRecepcionDevolucion' });
export type RechazoRecepcionDto = z.infer<typeof rechazoRecepcionSchema>;

/** Reintegro (CUU10.3): el método y, si no lo informa el procesador, la referencia de la operación. */
export const reintegroSchema = z
  .object({
    metodoDevolucion: z.enum(METODOS_OFRECIDOS),
    referencia: textoOpcional(100),
  })
  .strict()
  .meta({ id: 'ReintegroDevolucion' });
export type ReintegroDto = z.infer<typeof reintegroSchema>;

export const devolucionPaginaSchema = esquemaPagina({
  ordenables: ['fechaDevolucion', 'id', 'estado'],
  filtros: {
    estado: z.enum(EstadoDevolucion).optional(),
    motivo: z.enum(MotivoDevolucion).optional(),
    /** Las devoluciones de una venta, para enlazarlas desde su detalle. */
    ventaId: z.coerce.number().int().positive().optional(),
  },
}).extend({ direccion: z.enum(['asc', 'desc']).default('desc') });
export type DevolucionPaginaDto = z.infer<typeof devolucionPaginaSchema>;

/** Ventas que admiten una solicitud, para el selector de la solicitud. */
export const ventaDevolviblePaginaSchema = esquemaPagina({ ordenables: ['fechaVenta', 'id'] }).extend({
  direccion: z.enum(['asc', 'desc']).default('desc'),
});
export type VentaDevolviblePaginaDto = z.infer<typeof ventaDevolviblePaginaSchema>;

export const ventaParamsSchema = z.object({ ventaId: z.coerce.number().int().positive() });
export type VentaParamsDto = z.infer<typeof ventaParamsSchema>;
