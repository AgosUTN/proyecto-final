import { z } from 'zod';
import { esquemaPagina, filtroInactivos } from '../../shared/http/paginacion';

export const CUOTAS_MAXIMAS = 36;
export const DIAS_MAXIMOS = 365;

const campos = {
  nombre: z.string().trim().min(1).max(100),
  cantidadCuotas: z.number().int().min(1).max(CUOTAS_MAXIMAS),
  diasPrimeraCuota: z.number().int().min(0).max(DIAS_MAXIMOS),
  /** De 1 a 365 si hay más de una cuota; 0 con una sola cuota. */
  diasEntreCuotas: z.number().int().min(0).max(DIAS_MAXIMOS),
};

/**
 * Regla cruzada de las decisiones de implementación (CONDICION_PAGO): con una sola cuota, `diasEntreCuotas` vale 0; con
 * más de una, va de 1 a 365. El error apunta a `diasEntreCuotas` (`FUERA_DE_RANGO`).
 */
function validarDiasEntreCuotas(
  condicion: { cantidadCuotas: number; diasEntreCuotas: number },
  ctx: z.RefinementCtx,
): void {
  const { cantidadCuotas, diasEntreCuotas } = condicion;
  if (cantidadCuotas === 1 && diasEntreCuotas !== 0) {
    ctx.addIssue({
      code: 'too_big',
      origin: 'number',
      maximum: 0,
      inclusive: true,
      path: ['diasEntreCuotas'],
      input: diasEntreCuotas,
      message: 'diasEntreCuotas debe ser 0 cuando cantidadCuotas es 1.',
    });
  } else if (cantidadCuotas > 1 && diasEntreCuotas === 0) {
    ctx.addIssue({
      code: 'too_small',
      origin: 'number',
      minimum: 1,
      inclusive: true,
      path: ['diasEntreCuotas'],
      input: diasEntreCuotas,
      message: 'diasEntreCuotas debe estar entre 1 y 365 cuando cantidadCuotas es mayor que 1.',
    });
  }
}

export const condicionPagoAltaSchema = z
  .object(campos)
  .strict()
  .superRefine(validarDiasEntreCuotas)
  .meta({ id: 'CondicionPagoAlta' });
export type CondicionPagoAltaDto = z.infer<typeof condicionPagoAltaSchema>;

/** Formulario completo de edición (convenciones, sección 3.2). Incluye `activo`: la condición no se elimina. */
export const condicionPagoEdicionSchema = z
  .object({ ...campos, activo: z.boolean() })
  .strict()
  .superRefine(validarDiasEntreCuotas)
  .meta({ id: 'CondicionPagoEdicion' });
export type CondicionPagoEdicionDto = z.infer<typeof condicionPagoEdicionSchema>;

export const condicionPagoPaginaSchema = esquemaPagina({
  ordenables: ['nombre', 'cantidadCuotas', 'id'],
  filtros: { ...filtroInactivos },
});
export type CondicionPagoPaginaDto = z.infer<typeof condicionPagoPaginaSchema>;
