import { z } from 'zod';
import { CONDICIONES_IVA_NEGOCIO } from './datos-fiscales.schemas';

export const datosFiscalesDetalleDto = z
  .object({
    /** Once dígitos, sin guiones; `null` hasta que se informa. */
    cuit: z.string().nullable(),
    razonSocial: z.string().nullable(),
    /** Datos del negocio que exigen las facturas y sus notas; `null` hasta que se informan. */
    domicilioComercial: z.string().nullable(),
    ingresosBrutos: z.string().nullable(),
    /** Fecha sin hora (`1996-03-01`). */
    inicioActividades: z.string().nullable(),
    condicionIva: z.enum(CONDICIONES_IVA_NEGOCIO),
    puntoVenta: z.number().int(),
    alicuotaIvaGeneral: z.number(),
    preciosIncluyenIva: z.boolean(),
    montoMaximoTicket: z.number().nullable(),
    montoIdentificacionConsumidorFinal: z.number(),
    /** Si están el CUIT y la razón social: sin ellos no se registran ventas. */
    completos: z.boolean(),
    /** Fecha y hora de la última modificación (ISO 8601, UTC). */
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'DatosFiscalesDetalle' });
export type DatosFiscalesDetalleDto = z.infer<typeof datosFiscalesDetalleDto>;
