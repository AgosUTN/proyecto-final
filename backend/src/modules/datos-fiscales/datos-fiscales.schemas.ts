import { z } from 'zod';
import { CondicionIva } from '../../shared/condicion-iva';
import { cuitSchema } from '../../shared/cuit';
import { montoSchema } from '../../shared/dinero';
import { porcentajeSchema } from '../../shared/porcentaje';

/** Condiciones frente al IVA que puede tener el negocio (decisiones de implementación, DATOS_FISCALES). */
export const CONDICIONES_IVA_NEGOCIO = [
  CondicionIva.RESPONSABLE_INSCRIPTO,
  CondicionIva.MONOTRIBUTISTA,
  CondicionIva.EXENTO,
] as const;

/** Mayor punto de venta que admite ARCA: cinco dígitos. */
export const PUNTO_VENTA_MAXIMO = 99999;

/** El registro es único: la lectura no recibe parámetros. */
export const datosFiscalesConsultaSchema = z.object({}).strict();

/** Formulario completo de edición. */
export const datosFiscalesEdicionSchema = z
  .object({
    /** Con o sin guiones; se guarda con 11 dígitos. */
    cuit: cuitSchema,
    razonSocial: z.string().trim().min(1).max(150),
    condicionIva: z.enum(CONDICIONES_IVA_NEGOCIO),
    puntoVenta: z.number().int().min(1).max(PUNTO_VENTA_MAXIMO),
    /** De 0 a 100, con hasta dos decimales. */
    alicuotaIvaGeneral: porcentajeSchema,
    preciosIncluyenIva: z.boolean(),
    /** Sin valor, no hay umbral. */
    montoMaximoTicket: montoSchema.nullable(),
    montoIdentificacionConsumidorFinal: montoSchema,
  })
  .strict()
  .meta({ id: 'DatosFiscalesEdicion' });
export type DatosFiscalesEdicionDto = z.infer<typeof datosFiscalesEdicionSchema>;
