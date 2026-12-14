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
    /** Datos que exigen las facturas y sus notas (RG 1415). Opcionales: sin informarlos, no figuran en el archivo. */
    domicilioComercial: z.string().trim().min(1).max(150).nullable().default(null),
    /** Número de inscripción o la condición de no contribuyente, como «Exento». */
    ingresosBrutos: z.string().trim().min(1).max(30).nullable().default(null),
    /** Fecha sin hora: `1996-03-01`. */
    inicioActividades: z.iso.date().nullable().default(null),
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
