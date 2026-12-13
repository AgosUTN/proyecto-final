import { z } from 'zod';
import type { ProductoVariante } from './producto-variante.entity';

/** Datos que identifican a la variante de una línea en un documento de compra. */
export const varianteResumen = {
  varianteId: z.number().int(),
  codigoSku: z.string(),
  productoId: z.number().int(),
  producto: z.string(),
  color: z.string().nullable(),
  material: z.string().nullable(),
  tamanio: z.string().nullable(),
};

/** Requiere `producto` cargado. */
export function resumenDeVariante(v: ProductoVariante) {
  return {
    varianteId: v.id,
    codigoSku: v.codigoSku,
    productoId: v.producto.id,
    producto: v.producto.nombre,
    color: v.color ?? null,
    material: v.material ?? null,
    tamanio: v.tamanio ?? null,
  };
}
