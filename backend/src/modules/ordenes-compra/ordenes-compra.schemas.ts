import { z } from 'zod';
import { montoPositivoSchema } from '../../shared/dinero';
import { esquemaPagina } from '../../shared/http/paginacion';
import { TipoProducto } from '../productos/producto.entity';
import { EstadoOrdenCompra } from './orden-compra.entity';

/** Límites de una orden (decisiones de implementación, ORDEN_COMPRA). */
export const LINEAS_MAXIMAS = 100;
const CANTIDAD_MAXIMA = 100_000;
const OBSERVACIONES_MAXIMAS = 1000;
const MOTIVO_CIERRE_MAXIMO = 500;

const lineaSchema = z
  .object({
    varianteId: z.number().int().positive(),
    /** Entero mayor que 0. */
    cantidadSolicitada: z.number().int().min(1).max(CANTIDAD_MAXIMA),
    /** Mayor que 0, con hasta dos decimales. El formulario lo precarga con el costo vigente del producto. */
    precioUnitario: montoPositivoSchema,
  })
  .strict()
  .meta({ id: 'LineaOrdenCompraAlta' });

export const ordenCompraAltaSchema = z
  .object({
    proveedorId: z.number().int().positive(),
    /** Obligatoria y activa. El formulario la precarga con la habitual del proveedor. */
    condicionPagoId: z.number().int().positive(),
    /** Opcional: vacío, nulo o ausente se guarda como nulo. */
    observaciones: z
      .string()
      .trim()
      .max(OBSERVACIONES_MAXIMAS)
      .nullish()
      .transform((valor) => valor || null),
    lineas: z.array(lineaSchema).min(1).max(LINEAS_MAXIMAS),
  })
  .strict()
  .meta({ id: 'OrdenCompraAlta' });
export type OrdenCompraAltaDto = z.infer<typeof ordenCompraAltaSchema>;

export const cierreConFaltanteSchema = z
  .object({ motivo: z.string().trim().min(1).max(MOTIVO_CIERRE_MAXIMO) })
  .strict()
  .meta({ id: 'OrdenCompraCierreConFaltante' });
export type CierreConFaltanteDto = z.infer<typeof cierreConFaltanteSchema>;

/** Día calendario, como `2026-12-12`. */
const dia = z.iso.date().optional();

export const ordenCompraPaginaSchema = esquemaPagina({
  ordenables: ['fecha', 'numero', 'proveedor', 'total', 'id'],
  filtros: {
    estado: z.enum(EstadoOrdenCompra).optional(),
    proveedorId: z.coerce.number().int().positive().optional(),
    /** Órdenes emitidas desde este día, inclusive. */
    desde: dia,
    /** Órdenes emitidas hasta este día, inclusive. */
    hasta: dia,
  },
})
  // Lo más reciente primero, salvo que se pida otra dirección
  .extend({ direccion: z.enum(['asc', 'desc']).default('desc') })
  .refine((query) => !query.desde || !query.hasta || query.desde <= query.hasta, { path: ['hasta'] });
export type OrdenCompraPaginaDto = z.infer<typeof ordenCompraPaginaSchema>;

export const varianteElegiblePaginaSchema = esquemaPagina({
  ordenables: ['producto', 'sku'],
  filtros: {
    /** Proveedor de la orden: solo se ofrecen los productos que lo tienen entre sus proveedores (RNS-OC-10). */
    proveedorId: z.coerce.number().int().positive(),
    /** Tipo de las líneas ya cargadas: una orden es de bienes o de servicios. */
    tipo: z.enum(TipoProducto).optional(),
    /**
     * Solo las variantes de bienes cuyo stock disponible más lo pendiente de recibir es menor que el stock mínimo de su
     * producto.
     */
    soloBajoMinimo: z.stringbool().default(false),
  },
});
export type VarianteElegiblePaginaDto = z.infer<typeof varianteElegiblePaginaSchema>;

/** Proveedor de la sugerencia de reposición (CUU5.1). */
export const sugerenciaQuerySchema = z.object({ proveedorId: z.coerce.number().int().positive() });
export type SugerenciaQueryDto = z.infer<typeof sugerenciaQuerySchema>;

/** Órdenes de un proveedor que pueden recibir un remito (decisiones de implementación, RECEPCIÓN_MERCADERÍA). */
export const ordenPorRecibirPaginaSchema = esquemaPagina({
  ordenables: ['id'],
  filtros: { proveedorId: z.coerce.number().int().positive() },
});
export type OrdenPorRecibirPaginaDto = z.infer<typeof ordenPorRecibirPaginaSchema>;
