import { z } from 'zod';

/** Precio o costo vigente: el valor y desde cuándo rige. */
const vigenciaDto = z.object({
  valor: z.number(),
  /** ISO 8601, UTC. */
  desde: z.iso.datetime(),
});

export const productoFilaDto = z
  .object({
    id: z.number().int(),
    nombre: z.string(),
    codigoInterno: z.string(),
    /** Nombre de la categoría. */
    categoria: z.string(),
    cantidadVariantes: z.number().int(),
    /** Precio de venta vigente (RNS-STK-18); nulo si todavía no rige ninguno. */
    precio: z.number().nullable(),
    /** Suma del stock disponible de sus variantes (`stock_total`). */
    stockDisponible: z.number().int(),
    stockMinimo: z.number().int(),
    activo: z.boolean(),
  })
  .meta({ id: 'ProductoFila' });
export type ProductoFilaDto = z.infer<typeof productoFilaDto>;

export const varianteDto = z
  .object({
    id: z.number().int(),
    codigoSku: z.string(),
    color: z.string().nullable(),
    material: z.string().nullable(),
    tamanio: z.string().nullable(),
    esPrincipal: z.boolean(),
    altoCm: z.number().nullable(),
    anchoCm: z.number().nullable(),
    largoCm: z.number().nullable(),
    activo: z.boolean(),
    stockDisponible: z.number().int(),
  })
  .meta({ id: 'ProductoVariante' });
export type VarianteDto = z.infer<typeof varianteDto>;

/** Resultado de una acción masiva: cuántos productos cambiaron. */
export const accionMasivaDto = z
  .object({ actualizados: z.number().int() })
  .meta({ id: 'ProductoAccionMasiva' });
export type AccionMasivaDto = z.infer<typeof accionMasivaDto>;

export const productoDetalleDto = productoFilaDto
  .extend({
    descripcion: z.string(),
    categoriaId: z.number().int(),
    proveedores: z.array(z.object({ id: z.number().int(), razonSocial: z.string() })),
    pesoUnitario: z.number().nullable(),
    tamanioPorCapacidad: z.boolean(),
    precioVigente: vigenciaDto.nullable(),
    costoVigente: vigenciaDto.nullable(),
    /** Variantes en orden de alta; la principal primero. */
    variantes: z.array(varianteDto),
    /** ISO 8601, UTC. */
    fechaCreacion: z.iso.datetime(),
  })
  .meta({ id: 'ProductoDetalle' });
export type ProductoDetalleDto = z.infer<typeof productoDetalleDto>;
