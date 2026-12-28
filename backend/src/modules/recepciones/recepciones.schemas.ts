import { z } from 'zod';
import { esquemaPagina } from '../../shared/http/paginacion';
import { EstadoProducto, ResolucionIncidencia } from './linea-recepcion.entity';

/** Límites de una recepción (decisiones de implementación, RECEPCIÓN_MERCADERÍA). */
export const LINEAS_MAXIMAS = 200;
const ORDENES_MAXIMAS = 20;
const FACTURAS_MAXIMAS = 20;
const CANTIDAD_MAXIMA = 100_000;
const NUMERO_REMITO_MAXIMO = 50;
const OBSERVACIONES_MAXIMAS = 1000;
const OBSERVACION_LINEA_MAXIMA = 500;
const MOTIVO_MAXIMO = 500;

/** Texto opcional: vacío, nulo o ausente se guarda como nulo. */
const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .nullish()
    .transform((valor) => valor || null);

/** Ids de los documentos que se invocan, cada uno una sola vez. */
const idsSinRepetir = (maximo: number) =>
  z
    .array(z.number().int().positive())
    .max(maximo)
    .superRefine((ids, contexto) => {
      if (new Set(ids).size !== ids.length) contexto.addIssue({ code: 'invalid_value', values: [], input: ids });
    });

const cantidad = z.number().int().min(0).max(CANTIDAD_MAXIMA);

const lineaSchema = z
  .object({
    /**
     * Línea de orden que consume o, contra facturas, la de la línea de factura que cubre. Nula en una variante que no
     * figura en las órdenes o en una recepción sin orden.
     */
    lineaOrdenId: z.number().int().positive().nullable(),
    varianteId: z.number().int().positive(),
    /** Lo que declara el remito para el ítem: solo en la línea principal; 0 en las demás (RNS-REC-08). */
    cantidadRemito: cantidad,
    cantidadRecibida: cantidad,
    estadoProducto: z.enum(EstadoProducto),
    /** Obligatoria en DAÑADO e INCORRECTO (RNS-REC-05 y RNS-REC-06). */
    observacion: textoOpcional(OBSERVACION_LINEA_MAXIMA),
  })
  .strict()
  .superRefine((linea, contexto) => {
    if (linea.estadoProducto !== EstadoProducto.CONFORME && !linea.observacion) {
      contexto.addIssue({ code: 'invalid_type', expected: 'string', path: ['observacion'], input: null });
    }
  })
  .meta({ id: 'LineaRecepcionAlta' });

export const recepcionAltaSchema = z
  .object({
    proveedorId: z.number().int().positive(),
    numeroRemito: z.string().trim().min(1).max(NUMERO_REMITO_MAXIMO),
    /** Día de la recepción (`2026-12-12`); no puede ser futuro. */
    fechaRecepcion: z.iso.date(),
    observaciones: textoOpcional(OBSERVACIONES_MAXIMAS),
    /**
     * Órdenes del proveedor que consume. Vacía si se registra contra facturas o, con `compras:registrar-sin-orden`, sin
     * ninguna asociación.
     */
    ordenIds: idsSinRepetir(ORDENES_MAXIMAS),
    /** Facturas del proveedor que llegaron antes que el remito. No se combinan con órdenes. */
    facturaIds: idsSinRepetir(FACTURAS_MAXIMAS).default([]),
    lineas: z.array(lineaSchema).min(1).max(LINEAS_MAXIMAS),
    /** Obligatorio si alguna línea supera la tolerancia de cantidad, con `compras:aprobar-tolerancia`. */
    motivoAprobacion: textoOpcional(MOTIVO_MAXIMO),
  })
  .strict()
  .meta({ id: 'RecepcionAlta' });
export type RecepcionAltaDto = z.infer<typeof recepcionAltaSchema>;

export const resolucionSchema = z
  .object({
    resolucion: z.enum(ResolucionIncidencia),
    /** Obligatoria con ESPERAR_REPOSICION y no anterior al día de hoy; se ignora con las demás. */
    fechaEntregaComprometida: z.iso.date().nullish(),
    observacion: textoOpcional(MOTIVO_MAXIMO),
  })
  .strict()
  .superRefine((dto, contexto) => {
    if (dto.resolucion === ResolucionIncidencia.ESPERAR_REPOSICION && !dto.fechaEntregaComprometida) {
      contexto.addIssue({ code: 'invalid_type', expected: 'string', path: ['fechaEntregaComprometida'], input: null });
    }
  })
  .meta({ id: 'ResolucionIncidencia' });
export type ResolucionDto = z.infer<typeof resolucionSchema>;

export const lineaParamsSchema = z.object({ lineaId: z.coerce.number().int().positive() });
export type LineaParamsDto = z.infer<typeof lineaParamsSchema>;

/** Día calendario, como `2026-12-12`. */
const dia = z.iso.date().optional();

export const recepcionPaginaSchema = esquemaPagina({
  ordenables: ['fecha', 'remito', 'proveedor', 'id'],
  filtros: {
    proveedorId: z.coerce.number().int().positive().optional(),
    /** Recibidas desde este día, inclusive. */
    desde: dia,
    /** Recibidas hasta este día, inclusive. */
    hasta: dia,
    /** Solo las que tienen incidencias sin resolver. */
    conIncidencias: z.stringbool().default(false),
  },
})
  // Lo más reciente primero, salvo que se pida otra dirección
  .extend({ direccion: z.enum(['asc', 'desc']).default('desc') })
  .refine((query) => !query.desde || !query.hasta || query.desde <= query.hasta, { path: ['hasta'] });
export type RecepcionPaginaDto = z.infer<typeof recepcionPaginaSchema>;

export const incidenciaPaginaSchema = esquemaPagina({
  ordenables: ['fecha', 'id'],
  filtros: {
    proveedorId: z.coerce.number().int().positive().optional(),
    recepcionId: z.coerce.number().int().positive().optional(),
  },
}).extend({ direccion: z.enum(['asc', 'desc']).default('desc') });
export type IncidenciaPaginaDto = z.infer<typeof incidenciaPaginaSchema>;

/** Variantes de bienes del proveedor, para agregar una que no figura en las órdenes (RNS-REC-04). */
export const varianteRecepcionPaginaSchema = esquemaPagina({
  ordenables: ['producto', 'sku'],
  filtros: { proveedorId: z.coerce.number().int().positive() },
});
export type VarianteRecepcionPaginaDto = z.infer<typeof varianteRecepcionPaginaSchema>;

/** Facturas de un proveedor que esperan un remito (decisiones de implementación, RECEPCIÓN_MERCADERÍA). */
export const facturaPorRecibirPaginaSchema = esquemaPagina({
  ordenables: ['id'],
  filtros: { proveedorId: z.coerce.number().int().positive() },
});
export type FacturaPorRecibirPaginaDto = z.infer<typeof facturaPorRecibirPaginaSchema>;
