import { z } from 'zod';
import { montoPositivoSchema } from '../../shared/dinero';
import { esquemaPagina, filtroInactivos } from '../../shared/http/paginacion';

/** Si el número no tiene más decimales que los indicados. */
function decimales(cantidad: number) {
  const factor = 10 ** cantidad;
  return (valor: number) => Math.abs(valor * factor - Math.round(valor * factor)) < 1e-6;
}

/** Atributo opcional de una variante (RNS-STK-07): con al menos una letra o un número. */
const atributo = z
  .string()
  .trim()
  .max(50)
  .regex(/[\p{L}\p{N}]/u)
  .nullable();

/** Medida en centímetros (RNS-STK-17), opcional, con hasta dos decimales. */
const medida = z.number().positive().max(9999.99).refine(decimales(2), { abort: true }).nullable();

const camposVariante = {
  color: atributo,
  material: atributo,
  tamanio: atributo,
  altoCm: medida,
  anchoCm: medida,
  largoCm: medida,
};

const varianteAltaSchema = z.object(camposVariante).strict();

/** En la edición, una variante con `id` se actualiza; una sin `id` se crea; una que no se envía se elimina. */
const varianteEdicionSchema = z.object({ id: z.number().int().positive().optional(), ...camposVariante }).strict();

const campos = {
  nombre: z.string().trim().min(1).max(150),
  descripcion: z.string().trim().min(1).max(2000),
  stockMinimo: z.number().int().min(0).max(1_000_000),
  /** En kilogramos, con hasta tres decimales. */
  pesoUnitario: z.number().positive().max(99999.999).refine(decimales(3), { abort: true }).nullable(),
  tamanioPorCapacidad: z.boolean(),
  /** Categoría hoja y activa (RNS-CAT-05/06). */
  categoriaId: z.number().int().positive(),
  /** Uno o más proveedores activos (RNS-OC-10). */
  proveedorIds: z.array(z.number().int().positive()).min(1).max(20),
};

/**
 * Alta de un producto con sus variantes (RNS-STK-01), su precio y su costo iniciales. El código interno se guarda en
 * mayúsculas y no se edita después (forma parte de los SKU).
 */
export const productoAltaSchema = z
  .object({
    ...campos,
    codigoInterno: z
      .string()
      .trim()
      .toUpperCase()
      .min(1)
      .max(20)
      .regex(/^[A-Z0-9]+(-[A-Z0-9]+)*$/),
    precio: montoPositivoSchema,
    costo: montoPositivoSchema,
    variantes: z.array(varianteAltaSchema).min(1).max(50),
  })
  .strict()
  .meta({ id: 'ProductoAlta' });
export type ProductoAltaDto = z.infer<typeof productoAltaSchema>;

/**
 * Formulario completo de edición (convenciones, sección 3.2), sin el código interno. El precio y el costo se cambian
 * con sus acciones, para conservar el historial (RNS-STK-15).
 */
export const productoEdicionSchema = z
  .object({ ...campos, variantes: z.array(varianteEdicionSchema).min(1).max(50) })
  .strict()
  .meta({ id: 'ProductoEdicion' });
export type ProductoEdicionDto = z.infer<typeof productoEdicionSchema>;

/** Nuevo precio o costo con su fecha de vigencia (CUU9.2, RNS-STK-18). */
export const registroVigenciaSchema = z
  .object({
    valor: montoPositivoSchema,
    /** Instante desde el que rige, ISO 8601 con zona horaria. Puede ser futuro. */
    desde: z.iso.datetime({ offset: true }),
  })
  .strict()
  .meta({ id: 'RegistroVigencia' });
export type RegistroVigenciaDto = z.infer<typeof registroVigenciaSchema>;

/** Productos sobre los que se aplica una acción masiva desde el listado. */
const ids = z.array(z.number().int().positive()).min(1).max(100);

export const productoSeleccionSchema = z.object({ ids }).strict().meta({ id: 'ProductoSeleccion' });
export type ProductoSeleccionDto = z.infer<typeof productoSeleccionSchema>;

/** Cambio de categoría de varios productos a la vez; la categoría debe ser hoja y estar activa (RNS-CAT-06/07). */
export const productoCambioCategoriaSchema = z
  .object({ ids, categoriaId: z.number().int().positive() })
  .strict()
  .meta({ id: 'ProductoCambioCategoria' });
export type ProductoCambioCategoriaDto = z.infer<typeof productoCambioCategoriaSchema>;

/** Parámetros de las rutas de fotos de una variante. */
export const varianteParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  varianteId: z.coerce.number().int().positive(),
});
export type VarianteParamsDto = z.infer<typeof varianteParamsSchema>;

export const fotoParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  fotoId: z.coerce.number().int().positive(),
});
export type FotoParamsDto = z.infer<typeof fotoParamsSchema>;

export const archivoFotoParamsSchema = z.object({ fotoId: z.coerce.number().int().positive() });
export type ArchivoFotoParamsDto = z.infer<typeof archivoFotoParamsSchema>;

/** Nuevo orden de las fotos de una variante: todas sus fotos, la primera de la lista con orden 1 (RNS-STK-06). */
export const ordenFotosSchema = z
  .object({ ids: z.array(z.number().int().positive()).min(1).max(10) })
  .strict()
  .meta({ id: 'ProductoOrdenFotos' });
export type OrdenFotosDto = z.infer<typeof ordenFotosSchema>;

export const productoPaginaSchema = esquemaPagina({
  ordenables: ['nombre', 'codigoInterno', 'id'],
  filtros: {
    ...filtroInactivos,
    /** `true`: solo activos; `false`: solo inactivos. Requiere `incluirInactivos=true` para ver los inactivos. */
    activo: z.stringbool().optional(),
    categoriaId: z.coerce.number().int().positive().optional(),
    proveedorId: z.coerce.number().int().positive().optional(),
    /** `BAJO`: stock disponible menor que el mínimo; `SIN_STOCK`: sin unidades disponibles. */
    stock: z.enum(['BAJO', 'SIN_STOCK']).optional(),
  },
});
export type ProductoPaginaDto = z.infer<typeof productoPaginaSchema>;
