import { z } from 'zod';
import { NombreMedioPago } from '../medios-pago/medio-pago.entity';

/** Cobro de una cuota, con su recibo. */
export const reciboFilaDto = z
  .object({
    id: z.number().int(),
    /** Número con el que se muestra: `R-00031`. */
    numero: z.string(),
    fecha: z.iso.datetime(),
    ventaId: z.number().int(),
    /** Número de la venta: `V-00412`. */
    venta: z.string(),
    numeroCuota: z.number().int(),
    cantidadCuotas: z.number().int(),
    fechaVencimiento: z.iso.date(),
    saldoAnterior: z.number(),
    importe: z.number(),
    medioPago: z.enum(NombreMedioPago),
    referencia: z.string().nullable(),
    usuario: z.string(),
    /** `null` si el recibo está vigente. */
    fechaAnulacion: z.iso.datetime().nullable(),
  })
  .meta({ id: 'ReciboFila' });
export type ReciboFilaDto = z.infer<typeof reciboFilaDto>;
