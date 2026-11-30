import { z } from 'zod';

/** Mayor monto que admite una columna `DECIMAL(12,2)` (convenciones, sección 7.1). */
const MONTO_MAXIMO = 9_999_999_999.99;

/** Si el número no tiene más de dos decimales (tolera el error de representación de los decimales en coma flotante). */
function tieneHastaDosDecimales(valor: number): boolean {
  return Math.abs(valor * 100 - Math.round(valor * 100)) < 1e-6;
}

/**
 * Monto en pesos que llega en un JSON: número de 0 en adelante, con hasta dos decimales. Un valor con más decimales
 * responde `FORMATO_INVALIDO`.
 */
export const montoSchema = z.number().min(0).max(MONTO_MAXIMO).refine(tieneHastaDosDecimales, { abort: true });

/** Monto mayor que 0, como un precio o un costo. Un valor de 0 o negativo responde `FUERA_DE_RANGO`. */
export const montoPositivoSchema = z
  .number()
  .positive()
  .max(MONTO_MAXIMO)
  .refine(tieneHastaDosDecimales, { abort: true });

/**
 * Montos en centavos (convenciones, sección 7.1): los servicios operan con enteros, nunca con decimales en coma
 * flotante. Se guardan como `DECIMAL(12,2)` y viajan en JSON como número con dos decimales.
 */
export const dinero = {
  /** Convierte un monto en pesos a centavos enteros. */
  aCentavos(monto: number): number {
    return Math.round(monto * 100);
  },

  /** Convierte centavos enteros al monto en pesos con dos decimales. */
  aPesos(centavos: number): number {
    return Math.round(centavos) / 100;
  },

  /** Normaliza un monto a dos decimales exactos, pasando por centavos. */
  redondear(monto: number): number {
    return dinero.aPesos(dinero.aCentavos(monto));
  },
};
