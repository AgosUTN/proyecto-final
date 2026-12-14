import { z } from 'zod';
import { montoPositivoSchema, montoSchema } from '../../shared/dinero';
import { esquemaPagina } from '../../shared/http/paginacion';
import {
  EstadoComprobanteProveedor,
  LetraComprobanteProveedor,
  TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';

/** Límites de un comprobante (decisiones de implementación, COMPROBANTE_PROVEEDOR). */
export const LINEAS_MAXIMAS = 200;
const REMITOS_MAXIMOS = 20;
const CANTIDAD_MAXIMA = 100_000;
const PUNTO_VENTA_MAXIMO = 99_999;
const NUMERO_MAXIMO = 99_999_999;
const MOTIVO_MAXIMO = 500;

/** Datos que se copian del comprobante recibido, comunes a la factura y a la nota de crédito. */
const datosFiscales = {
  puntoVenta: z.number().int().min(1).max(PUNTO_VENTA_MAXIMO),
  numero: z.number().int().min(1).max(NUMERO_MAXIMO),
  /** Día del documento fiscal (`2026-12-12`); no puede ser futuro. */
  fechaEmision: z.iso.date(),
  /** Catorce dígitos, si el comprobante lo tiene. */
  cae: z
    .string()
    .trim()
    .regex(/^\d{14}$/)
    .nullish()
    .transform((valor) => valor ?? null),
  /** Solo con el CAE. */
  fechaVencimientoCae: z.iso
    .date()
    .nullish()
    .transform((valor) => valor ?? null),
  importeNeto: montoSchema,
  importeIva: montoSchema,
  importeExento: montoSchema,
  importePercepciones: montoSchema,
  /** Suma de los cuatro importes anteriores. */
  importeTotal: montoPositivoSchema,
};

/** El vencimiento del CAE se informa solo con el CAE. */
function controlarCae(
  dto: { cae: string | null; fechaVencimientoCae: string | null },
  contexto: z.RefinementCtx,
): void {
  if (dto.fechaVencimientoCae && !dto.cae) {
    contexto.addIssue({ code: 'invalid_type', expected: 'string', path: ['cae'], input: null });
  }
}

const lineaFacturaSchema = z
  .object({
    /** Línea de orden que factura; nula sin orden o en una variante que no figura en ella. */
    lineaOrdenId: z.number().int().positive().nullable(),
    varianteId: z.number().int().positive(),
    cantidad: z.number().int().min(1).max(CANTIDAD_MAXIMA),
    /** Neto de IVA. */
    precioUnitario: montoSchema,
  })
  .strict()
  .meta({ id: 'LineaFacturaProveedorAlta' });

export const facturaAltaSchema = z
  .object({
    proveedorId: z.number().int().positive(),
    letra: z.enum(LetraComprobanteProveedor),
    ...datosFiscales,
    /** Orden que consume, si la factura llegó antes que el remito o es de servicios. No se combina con remitos. */
    ordenId: z.number().int().positive().nullable(),
    /** Remitos que llegaron antes que la factura. */
    recepcionIds: z
      .array(z.number().int().positive())
      .max(REMITOS_MAXIMOS)
      .superRefine((ids, contexto) => {
        if (new Set(ids).size !== ids.length) contexto.addIssue({ code: 'invalid_value', values: [], input: ids });
      })
      .default([]),
    /** Obligatoria en una factura sin orden. Con orden se copia la de la orden y este valor se ignora. */
    condicionPagoId: z
      .number()
      .int()
      .positive()
      .nullish()
      .transform((valor) => valor ?? null),
    lineas: z.array(lineaFacturaSchema).min(1).max(LINEAS_MAXIMAS),
    /** Obligatorio si la factura supera alguna tolerancia, con `compras:aprobar-tolerancia`. */
    motivoAprobacion: z
      .string()
      .trim()
      .max(MOTIVO_MAXIMO)
      .nullish()
      .transform((valor) => valor || null),
  })
  .strict()
  .superRefine(controlarCae)
  .meta({ id: 'FacturaProveedorAlta' });
export type FacturaAltaDto = z.infer<typeof facturaAltaSchema>;

const lineaNotaSchema = z
  .object({
    /** Línea de la factura que acredita. */
    lineaFacturaId: z.number().int().positive(),
    /** Unidades que descuenta; 0 ajusta solo el importe. */
    cantidad: z.number().int().min(0).max(CANTIDAD_MAXIMA),
    /** Neto de IVA. Se ignora con cantidad 0. */
    precioUnitario: montoSchema,
    /** Importe de una línea con cantidad 0, que lo exige; se ignora en las demás. */
    importe: montoPositivoSchema.nullish().transform((valor) => valor ?? null),
    /** Incidencia resuelta con NOTA_CREDITO_PROVEEDOR que cubre la línea. Esa línea no cuenta para la imputación. */
    lineaRecepcionId: z
      .number()
      .int()
      .positive()
      .nullish()
      .transform((valor) => valor ?? null),
  })
  .strict()
  .superRefine((linea, contexto) => {
    if (linea.cantidad > 0) return;
    if (linea.importe === null) {
      contexto.addIssue({ code: 'invalid_type', expected: 'number', path: ['importe'], input: null });
    }
    if (linea.lineaRecepcionId !== null) {
      // Cubrir una incidencia acredita sus unidades
      contexto.addIssue({ code: 'too_small', origin: 'number', minimum: 1, path: ['cantidad'], input: 0 });
    }
  })
  .meta({ id: 'LineaNotaCreditoProveedorAlta' });

export const notaCreditoAltaSchema = z
  .object({
    /** Factura que acredita; la nota lleva su letra y su proveedor. */
    facturaId: z.number().int().positive(),
    ...datosFiscales,
    lineas: z.array(lineaNotaSchema).min(1).max(LINEAS_MAXIMAS),
  })
  .strict()
  .superRefine(controlarCae)
  .meta({ id: 'NotaCreditoProveedorAlta' });
export type NotaCreditoAltaDto = z.infer<typeof notaCreditoAltaSchema>;

/** Día calendario, como `2026-12-12`. */
const dia = z.iso.date().optional();

export const comprobanteProveedorPaginaSchema = esquemaPagina({
  ordenables: ['fecha', 'proveedor', 'total', 'id'],
  filtros: {
    proveedorId: z.coerce.number().int().positive().optional(),
    tipo: z.enum(TipoComprobanteProveedor).optional(),
    estado: z.enum(EstadoComprobanteProveedor).optional(),
    /** Emitidos desde este día, inclusive. */
    desde: dia,
    /** Emitidos hasta este día, inclusive. */
    hasta: dia,
    /** Sin los anulados: las facturas que admiten una nota de crédito. */
    soloVigentes: z.stringbool().default(false),
  },
})
  // Lo más reciente primero, salvo que se pida otra dirección
  .extend({ direccion: z.enum(['asc', 'desc']).default('desc') })
  .refine((query) => !query.desde || !query.hasta || query.desde <= query.hasta, { path: ['hasta'] });
export type ComprobanteProveedorPaginaDto = z.infer<typeof comprobanteProveedorPaginaSchema>;

/** Órdenes o remitos de un proveedor que puede invocar una factura. */
export const porFacturarPaginaSchema = esquemaPagina({
  ordenables: ['id'],
  filtros: { proveedorId: z.coerce.number().int().positive() },
});
export type PorFacturarPaginaDto = z.infer<typeof porFacturarPaginaSchema>;

export const propuestaQuerySchema = z.object({ proveedorId: z.coerce.number().int().positive() });
export type PropuestaQueryDto = z.infer<typeof propuestaQuerySchema>;
