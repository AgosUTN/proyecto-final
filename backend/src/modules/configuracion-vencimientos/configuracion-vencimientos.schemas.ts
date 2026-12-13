import { z } from 'zod';

const DIAS_MAXIMOS = 60;

/** El registro es único: la lectura no recibe parámetros. */
export const configuracionVencimientosConsultaSchema = z.object({}).strict();

export const configuracionVencimientosEdicionSchema = z
  .object({ diasAnticipacionVencimientos: z.number().int().min(0).max(DIAS_MAXIMOS) })
  .strict()
  .meta({ id: 'ConfiguracionVencimientosEdicion' });
export type ConfiguracionVencimientosEdicionDto = z.infer<typeof configuracionVencimientosEdicionSchema>;
