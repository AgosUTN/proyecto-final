import { z } from 'zod';

/** El registro es único: la lectura no recibe parámetros. */
export const politicaDevolucionConsultaSchema = z.object({}).strict();

/** Días corridos desde la entrega que la Ley 24.240 (artículo 34) otorga, como mínimo, en una venta a distancia. */
export const DIAS_MINIMOS_A_DISTANCIA = 10;

/** Formulario completo de edición. */
export const politicaDevolucionEdicionSchema = z
  .object({
    /** Días desde la compra en los que se acepta una devolución sin motivo en las ventas en el local, de 0 a 365. */
    diasHastaSinMotivo: z.number().int().min(0).max(365),
    /** Los de las ventas a distancia, desde la entrega, de 10 a 365. */
    diasHastaSinMotivoDistancia: z.number().int().min(DIAS_MINIMOS_A_DISTANCIA).max(365),
  })
  .strict()
  .meta({ id: 'PoliticaDevolucionEdicion' });
export type PoliticaDevolucionEdicionDto = z.infer<typeof politicaDevolucionEdicionSchema>;
