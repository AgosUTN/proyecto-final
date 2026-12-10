import { z } from 'zod';
import { montoPositivoSchema } from '../../shared/dinero';
import { esquemaPagina, filtroInactivos } from '../../shared/http/paginacion';
import { porcentajeSchema } from '../../shared/porcentaje';
import { TipoProducto } from './producto.entity';
import { erroresDeTolerancias, type CampoTolerancia, type ToleranciasDeProducto } from './productos.tolerancias';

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

/** Datos que tienen todos los productos. */
const camposComunes = {
  nombre: z.string().trim().min(1).max(150),
  descripcion: z.string().trim().min(1).max(2000),
  /** Categoría hoja y activa (RNS-CAT-05/06). */
  categoriaId: z.number().int().positive(),
  /** Uno o más proveedores activos (RNS-OC-10). */
  proveedorIds: z.array(z.number().int().positive()).min(1).max(20),
};

/** Datos de stock y envío: solo los tiene un bien (decisiones de implementación, PRODUCTO). */
const camposDeBien = {
  stockMinimo: z.number().int().min(0).max(1_000_000),
  /** En kilogramos, con hasta tres decimales. */
  pesoUnitario: z.number().positive().max(99999.999).refine(decimales(3), { abort: true }).nullable(),
  tamanioPorCapacidad: z.boolean(),
};

/**
 * Tolerancias de compra (decisiones de implementación, PRODUCTO y TOLERANCIA_COMPRA). Con `usaToleranciaBase` en
 * verdadero, las dos llegan en nulo y rigen las generales; en falso, son obligatorias, de 0 a 100 con hasta dos
 * decimales.
 */
const camposTolerancia = {
  usaToleranciaBase: z.boolean(),
  toleranciaPrecioPorcentaje: porcentajeSchema.nullable(),
  toleranciaCantidadPorcentaje: porcentajeSchema.nullable(),
};

/**
 * Traduce los errores de las tolerancias a issues de Zod, con los mismos códigos por campo que la validación de forma:
 * `REQUERIDO` si falta una tolerancia propia y `VALOR_NO_PERMITIDO` si llega una con la tolerancia base.
 */
function refinarTolerancias(campos: readonly CampoTolerancia[]) {
  return (dto: ToleranciasDeProducto, ctx: z.RefinementCtx) => {
    for (const [campo, codigo] of Object.entries(erroresDeTolerancias(dto, campos))) {
      if (codigo === 'REQUERIDO') {
        ctx.addIssue({ code: 'invalid_type', expected: 'number', input: null, path: [campo] });
      } else {
        ctx.addIssue({ code: 'invalid_value', values: [null], input: dto[campo as CampoTolerancia], path: [campo] });
      }
    }
  };
}

/** Único (RNS-STK-10), en mayúsculas; no se edita después del alta porque forma parte de los SKU. */
const codigoInterno = z
  .string()
  .trim()
  .toUpperCase()
  .min(1)
  .max(20)
  .regex(/^[A-Z0-9]+(-[A-Z0-9]+)*$/);

/** Alta de un bien con sus variantes (RNS-STK-01), su precio y su costo iniciales. */
const productoAltaBienSchema = z
  .object({
    tipo: z.literal(TipoProducto.BIEN),
    ...camposComunes,
    ...camposDeBien,
    ...camposTolerancia,
    codigoInterno,
    precio: montoPositivoSchema,
    costo: montoPositivoSchema,
    variantes: z.array(varianteAltaSchema).min(1).max(50),
  })
  .strict()
  .superRefine(refinarTolerancias(['toleranciaPrecioPorcentaje', 'toleranciaCantidadPorcentaje']))
  .meta({ id: 'ProductoAltaBien' });

/**
 * Alta de un servicio (decisiones de implementación, PRODUCTO): sin precio de venta, stock, peso ni variantes. El
 * sistema le crea una sola variante, la principal, con el código interno como SKU.
 */
const productoAltaServicioSchema = z
  .object({
    tipo: z.literal(TipoProducto.SERVICIO),
    ...camposComunes,
    usaToleranciaBase: camposTolerancia.usaToleranciaBase,
    toleranciaPrecioPorcentaje: camposTolerancia.toleranciaPrecioPorcentaje,
    /** Se ignora: en un servicio, la tolerancia de cantidad vale siempre 0. */
    toleranciaCantidadPorcentaje: porcentajeSchema.nullable().optional(),
    codigoInterno,
    costo: montoPositivoSchema,
  })
  .strict()
  .superRefine(refinarTolerancias(['toleranciaPrecioPorcentaje']))
  .meta({ id: 'ProductoAltaServicio' });

/**
 * Alta de un producto según su `tipo`, que no se edita después. El código interno se guarda en mayúsculas y no se
 * edita después (forma parte de los SKU).
 */
export const productoAltaSchema = z
  .discriminatedUnion('tipo', [productoAltaBienSchema, productoAltaServicioSchema])
  .meta({ id: 'ProductoAlta' });
export type ProductoAltaDto = z.infer<typeof productoAltaSchema>;
export type ProductoAltaBienDto = z.infer<typeof productoAltaBienSchema>;

/**
 * Formulario completo de edición (convenciones, sección 3.2), sin el tipo ni el código interno, que no se editan. El
 * precio y el costo se cambian con sus acciones, para conservar el historial (RNS-STK-15). Como el esquema no conoce el
 * tipo, el servicio controla que un servicio conserve sus datos fijos y la tolerancia de cantidad de un bien.
 */
export const productoEdicionSchema = z
  .object({
    ...camposComunes,
    ...camposDeBien,
    ...camposTolerancia,
    variantes: z.array(varianteEdicionSchema).min(1).max(50),
  })
  .strict()
  .superRefine(refinarTolerancias(['toleranciaPrecioPorcentaje']))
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
    tipo: z.enum(TipoProducto).optional(),
    /** `BAJO`: stock disponible menor que el mínimo; `SIN_STOCK`: sin unidades disponibles. */
    stock: z.enum(['BAJO', 'SIN_STOCK']).optional(),
  },
});
export type ProductoPaginaDto = z.infer<typeof productoPaginaSchema>;
