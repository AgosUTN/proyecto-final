import { z } from 'zod';

/** El registro es único: la lectura no recibe parámetros. */
export const politicaDevolucionConsultaSchema = z.object({}).strict();

/** Formulario completo de edición. */
export const politicaDevolucionEdicionSchema = z
  .object({
    /** Días desde la compra en los que se acepta una devolución sin motivo, de 0 a 365. */
    diasHastaSinMotivo: z.number().int().min(0).max(365),
  })
  .strict()
  .meta({ id: 'PoliticaDevolucionEdicion' });
export type PoliticaDevolucionEdicionDto = z.infer<typeof politicaDevolucionEdicionSchema>;
