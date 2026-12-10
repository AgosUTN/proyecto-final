import { z } from 'zod';
import { TipoProducto } from './producto.entity';

/** Precio o costo vigente: el valor y desde cuándo rige. */
const vigenciaDto = z.object({
  valor: z.number(),
  /** ISO 8601, UTC. */
  desde: z.iso.datetime(),
});

export const productoFilaDto = z
  .object({
    id: z.number().int(),
    /** BIEN o SERVICIO. Un servicio no tiene stock ni precio de venta y solo se usa en compras. */
    tipo: z.enum(TipoProducto),
    nombre: z.string(),
    codigoInterno: z.string(),
    /** Nombre de la categoría. */
    categoria: z.string(),
    cantidadVariantes: z.number().int(),
    /** Precio de venta vigente (RNS-STK-18); nulo si todavía no rige ninguno. */
    precio: z.number().nullable(),
    /** Próximo precio programado: el de fecha futura más cercana; nulo si no hay. */
    precioProximo: vigenciaDto.nullable(),
    /** Dirección de la primera foto de la variante principal (RNS-STK-06); nula si no tiene fotos. */
    fotoPrincipal: z.string().nullable(),
    /** Suma del stock disponible de sus variantes (`stock_total`). */
    stockDisponible: z.number().int(),
    stockMinimo: z.number().int(),
    activo: z.boolean(),
  })
  .meta({ id: 'ProductoFila' });
export type ProductoFilaDto = z.infer<typeof productoFilaDto>;

/** Foto de una variante: se muestra desde `url`, en orden ascendente (RNS-STK-04/06). */
export const fotoDto = z
  .object({ id: z.number().int(), url: z.string(), orden: z.number().int() })
  .meta({ id: 'ProductoFoto' });
export type FotoDto = z.infer<typeof fotoDto>;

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
    /** Fotos propias, en orden. Sin fotos propias, se muestran las de la variante principal (RNS-STK-05). */
    fotos: z.array(fotoDto),
  })
  .meta({ id: 'ProductoVariante' });
export type VarianteDto = z.infer<typeof varianteDto>;

/** Resultado de una acción masiva: cuántos productos cambiaron. */
export const accionMasivaDto = z
  .object({ actualizados: z.number().int() })
  .meta({ id: 'ProductoAccionMasiva' });
export type AccionMasivaDto = z.infer<typeof accionMasivaDto>;

/** Registro del historial de precios o de costos. */
const registroHistorialDto = z.object({
  valor: z.number(),
  /** ISO 8601, UTC. */
  desde: z.iso.datetime(),
  /** Si es el que rige hoy (RNS-STK-18). */
  vigente: z.boolean(),
});

/** Historial de precios y costos, del más reciente al más antiguo (RNS-STK-15). */
export const historialDto = z
  .object({ precios: z.array(registroHistorialDto), costos: z.array(registroHistorialDto) })
  .meta({ id: 'ProductoHistorial' });
export type HistorialDto = z.infer<typeof historialDto>;

export const productoDetalleDto = productoFilaDto
  .extend({
    descripcion: z.string(),
    categoriaId: z.number().int(),
    proveedores: z.array(z.object({ id: z.number().int(), razonSocial: z.string() })),
    pesoUnitario: z.number().nullable(),
    tamanioPorCapacidad: z.boolean(),
    /** Si usa las tolerancias de compra generales; en ese caso, las propias son nulas. */
    usaToleranciaBase: z.boolean(),
    toleranciaPrecioPorcentaje: z.number().nullable(),
    /** En un servicio vale siempre 0. */
    toleranciaCantidadPorcentaje: z.number().nullable(),
    precioVigente: vigenciaDto.nullable(),
    costoVigente: vigenciaDto.nullable(),
    /** Variantes en orden de alta; la principal primero. */
    variantes: z.array(varianteDto),
    /** ISO 8601, UTC. */
    fechaCreacion: z.iso.datetime(),
  })
  .meta({ id: 'ProductoDetalle' });
export type ProductoDetalleDto = z.infer<typeof productoDetalleDto>;
