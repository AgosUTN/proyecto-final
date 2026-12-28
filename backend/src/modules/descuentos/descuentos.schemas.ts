import { z } from 'zod';
import { montoPositivoSchema } from '../../shared/dinero';
import { porcentajeSchema } from '../../shared/porcentaje';
import { esquemaPagina } from '../../shared/http/paginacion';
import { AplicableA, TipoDescuento } from './descuento.entity';

/** Estado de un descuento, derivado de sus fechas: no se guarda (decisiones de implementación, DESCUENTO). */
export const ESTADOS_DESCUENTO = ['PROGRAMADO', 'VIGENTE', 'FINALIZADO', 'CANCELADO'] as const;
export type EstadoDescuento = (typeof ESTADOS_DESCUENTO)[number];

export const CANTIDAD_MINIMA_MAXIMA = 99_999;

/** Relación del alcance que corresponde a cada `aplicableA`; TODA_TIENDA no tiene ninguna. */
const CAMPO_DEL_ALCANCE = {
  [AplicableA.TODA_TIENDA]: null,
  [AplicableA.CATEGORIA]: 'categoriaId',
  [AplicableA.PRODUCTO]: 'productoId',
  [AplicableA.PRODUCTO_VARIANTE]: 'varianteId',
} as const;
const CAMPOS_DE_ALCANCE = ['categoriaId', 'productoId', 'varianteId'] as const;

const idOpcional = z.number().int().positive().nullable();

const descuentoBase = z.object({
  nombre: z.string().trim().min(1).max(100),
  tipoDescuento: z.enum(TipoDescuento),
  /** Porcentaje de 0,01 a 100 o importe por unidad mayor que 0, con hasta dos decimales. */
  valor: montoPositivoSchema,
  aplicableA: z.enum(AplicableA),
  /** Obligatorio solo con el alcance que le corresponde; nulo en los demás. */
  categoriaId: idOpcional,
  productoId: idOpcional,
  varianteId: idOpcional,
  fechaInicio: z.iso.date(),
  /** Igual o posterior a `fechaInicio`. */
  fechaFin: z.iso.date(),
  cantidadMinimaCompra: z.number().int().min(1).max(CANTIDAD_MINIMA_MAXIMA),
});
type DescuentoBase = z.infer<typeof descuentoBase>;

/**
 * Reglas cruzadas (decisiones de implementación, DESCUENTO): un porcentaje no supera 100; el alcance lleva solo la
 * relación que le corresponde (`REQUERIDO` si falta, `VALOR_NO_PERMITIDO` si sobra); la fecha de fin no es anterior a la
 * de inicio (`FUERA_DE_RANGO`).
 */
function validarReglas(d: DescuentoBase, ctx: z.RefinementCtx): void {
  if (d.tipoDescuento === TipoDescuento.PORCENTAJE && d.valor > 100) {
    ctx.addIssue({
      code: 'too_big',
      origin: 'number',
      maximum: 100,
      inclusive: true,
      path: ['valor'],
      input: d.valor,
      message: 'Un porcentaje no puede superar 100.',
    });
  }
  const requerido = CAMPO_DEL_ALCANCE[d.aplicableA];
  for (const campo of CAMPOS_DE_ALCANCE) {
    if (campo === requerido && d[campo] === null) {
      ctx.addIssue({
        code: 'invalid_type',
        expected: 'number',
        path: [campo],
        input: null,
        message: `${campo} es obligatorio cuando aplicableA es ${d.aplicableA}.`,
      });
    } else if (campo !== requerido && d[campo] !== null) {
      ctx.addIssue({
        code: 'invalid_value',
        values: [null],
        path: [campo],
        input: d[campo],
        message: `${campo} debe ser nulo cuando aplicableA es ${d.aplicableA}.`,
      });
    }
  }
  if (d.fechaFin < d.fechaInicio) {
    ctx.addIssue({
      code: 'too_small',
      origin: 'date',
      minimum: 0,
      inclusive: true,
      path: ['fechaFin'],
      input: d.fechaFin,
      message: 'La fecha de fin no puede ser anterior a la de inicio.',
    });
  }
}

export const descuentoAltaSchema = descuentoBase.strict().superRefine(validarReglas).meta({ id: 'DescuentoAlta' });
export type DescuentoAltaDto = z.infer<typeof descuentoAltaSchema>;

/** Formulario completo de edición (convenciones, sección 3.2): los mismos campos que el alta. */
export const descuentoEdicionSchema = descuentoBase
  .strict()
  .superRefine(validarReglas)
  .meta({ id: 'DescuentoEdicion' });
export type DescuentoEdicionDto = z.infer<typeof descuentoEdicionSchema>;

export const descuentoPaginaSchema = esquemaPagina({
  ordenables: ['fechaInicio', 'nombre', 'fechaFin', 'id'],
  filtros: {
    estado: z.enum(ESTADOS_DESCUENTO).optional(),
    aplicableA: z.enum(AplicableA).optional(),
  },
});
export type DescuentoPaginaDto = z.infer<typeof descuentoPaginaSchema>;

/** Variantes que admite una liquidación en una sola operación: las de una página del listado de sin rotación. */
export const VARIANTES_POR_LIQUIDACION = 100;

/**
 * Promoción de liquidación (CUU8.2; decisiones de implementación, DESCUENTO): un porcentaje para las variantes elegidas
 * en el listado de sin rotación. Crea un descuento por variante, desde la primera unidad.
 */
export const liquidacionAltaSchema = z
  .object({
    nombre: z.string().trim().min(1).max(100),
    /** De 0,01 a 100, con hasta dos decimales. */
    porcentaje: z.number().positive().pipe(porcentajeSchema),
    fechaInicio: z.iso.date(),
    /** Igual o posterior a `fechaInicio`. */
    fechaFin: z.iso.date(),
    /** Sin repetidos. */
    varianteIds: z
      .array(z.number().int().positive())
      .min(1)
      .max(VARIANTES_POR_LIQUIDACION)
      .refine((ids) => new Set(ids).size === ids.length, { message: 'Una variante no puede repetirse.' }),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.fechaFin < d.fechaInicio) {
      ctx.addIssue({
        code: 'too_small',
        origin: 'date',
        minimum: 0,
        inclusive: true,
        path: ['fechaFin'],
        input: d.fechaFin,
        message: 'La fecha de fin no puede ser anterior a la de inicio.',
      });
    }
  })
  .meta({ id: 'LiquidacionAlta' });
export type LiquidacionAltaDto = z.infer<typeof liquidacionAltaSchema>;
