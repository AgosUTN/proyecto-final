import { z } from 'zod';
import { AplicableA, TipoDescuento } from './descuento.entity';
import { ESTADOS_DESCUENTO } from './descuentos.schemas';

export const descuentoFilaDto = z
  .object({
    id: z.number().int(),
    nombre: z.string(),
    tipoDescuento: z.enum(TipoDescuento),
    /** Porcentaje o importe por unidad, según `tipoDescuento`. */
    valor: z.number(),
    aplicableA: z.enum(AplicableA),
    /** Nombre de la categoría, del producto o de la variante («Producto · Color · Tamaño»); nulo en TODA_TIENDA. */
    alcance: z.string().nullable(),
    cantidadMinimaCompra: z.number().int(),
    fechaInicio: z.iso.date(),
    fechaFin: z.iso.date(),
    fechaCancelacion: z.iso.date().nullable(),
    /** Derivado de las fechas y de la cancelación, con el día de hoy en Argentina. */
    estado: z.enum(ESTADOS_DESCUENTO),
  })
  .meta({ id: 'DescuentoFila' });
export type DescuentoFilaDto = z.infer<typeof descuentoFilaDto>;

const referenciaDto = z.object({ id: z.number().int(), nombre: z.string() });

export const descuentoDetalleDto = descuentoFilaDto
  .extend({
    categoria: referenciaDto.nullable(),
    producto: referenciaDto.nullable(),
    variante: referenciaDto.extend({ codigoSku: z.string() }).nullable(),
    /** Fecha y hora de la última modificación (ISO 8601, UTC). */
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'DescuentoDetalle' });
export type DescuentoDetalleDto = z.infer<typeof descuentoDetalleDto>;
