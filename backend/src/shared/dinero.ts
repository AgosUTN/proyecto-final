import { Type, type EntityProperty, type Platform } from '@mikro-orm/core';
import { z } from 'zod';

/**
 * Montos del sistema (convenciones, sección 7.1). En la base se guardan como `DECIMAL(12,2)`, en la entidad y en el
 * servicio como centavos enteros y en el JSON como número con dos decimales.
 */

/** Precisión y escala de las columnas de montos. */
const PRECISION = 12;
const ESCALA = 2;

/** Mayor importe que admite una columna `DECIMAL(12,2)`, en centavos. */
const CENTAVOS_MAXIMOS = 10 ** PRECISION - 1;

/** Mayor importe que admite una columna `DECIMAL(12,2)`: 9.999.999.999,99. */
export const MONTO_MAXIMO = CENTAVOS_MAXIMOS / 100;

/** Monto escrito en decimal: signo opcional, parte entera y hasta dos decimales. */
const FORMATO_DECIMAL = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Centavos de un monto escrito en decimal, o `null` si tiene más de dos decimales o no es un entero seguro. Opera
 * sobre el texto y no multiplica, porque en punto flotante `19.99 * 100` da `1998.9999999999998`.
 */
function centavosDeTexto(texto: string): number | null {
  const partes = FORMATO_DECIMAL.exec(texto);
  if (!partes) return null;
  const [, signo, enteros, decimales = ''] = partes;
  const centavos = Number(enteros + decimales.padEnd(ESCALA, '0'));
  if (!Number.isSafeInteger(centavos)) return null;
  return signo === '-' && centavos !== 0 ? -centavos : centavos;
}

/**
 * Centavos de un monto. `String(monto)` es la representación decimal más corta del número, la misma que se escribió:
 * `String(19.99)` es `'19.99'`, aunque el número guardado no sea exactamente 19,99.
 */
function centavosDeMonto(monto: number): number | null {
  return Number.isFinite(monto) ? centavosDeTexto(String(monto)) : null;
}

/**
 * Importe de entrada: número mayor o igual a 0, con hasta dos decimales, que entre en `DECIMAL(12,2)`. Da los mismos
 * códigos por campo que `porcentajeSchema`: `REQUERIDO`, `FORMATO_INVALIDO` (otro tipo o más de dos decimales) y
 * `FUERA_DE_RANGO`.
 */
export const montoSchema = z
  .number()
  .min(0)
  .max(MONTO_MAXIMO)
  .refine((valor) => centavosDeMonto(valor) !== null, { abort: true });

/**
 * Importe mayor que 0, como un precio o un costo. Mismos códigos que `montoSchema`; un valor de 0 o negativo responde
 * `FUERA_DE_RANGO`.
 */
export const montoPositivoSchema = z
  .number()
  .positive()
  .max(MONTO_MAXIMO)
  .refine((valor) => centavosDeMonto(valor) !== null, { abort: true });

/** Convierte un monto validado (número con hasta dos decimales) a centavos enteros, sin redondeo: 19.99 da 1999. */
export function montoACentavos(monto: number): number {
  const centavos = centavosDeMonto(monto);
  if (centavos === null) throw new RangeError(`El valor ${monto} no es un monto con hasta dos decimales.`);
  return centavos;
}

/**
 * Convierte centavos enteros al monto que viaja en el JSON: 1999 da 19.99. La división de enteros da el número más
 * cercano al decimal exacto, el mismo que se obtiene al escribir `19.99`.
 */
export function centavosAMonto(centavos: number): number {
  if (!Number.isSafeInteger(centavos)) throw new RangeError(`El valor ${centavos} no es un importe en centavos.`);
  return centavos / 100;
}

/**
 * Tipo de columna de los montos: `DECIMAL(12,2)` en la base y centavos enteros en la entidad. La conversión es por
 * texto en ambos sentidos, sin pasar por un decimal de punto flotante. Se declara con `@Property({ type: MontoType })`.
 */
export class MontoType extends Type<number | null | undefined, string | null | undefined> {
  /** Centavos de la entidad → texto decimal de la base: 1999 da `'19.99'`. */
  override convertToDatabaseValue(centavos: number | null | undefined): string | null | undefined {
    if (centavos == null) return centavos;
    if (!Number.isSafeInteger(centavos) || Math.abs(centavos) > CENTAVOS_MAXIMOS) {
      throw new RangeError(`El importe de ${centavos} centavos no entra en una columna DECIMAL(12,2).`);
    }
    const digitos = String(Math.abs(centavos)).padStart(ESCALA + 1, '0');
    return `${centavos < 0 ? '-' : ''}${digitos.slice(0, -ESCALA)}.${digitos.slice(-ESCALA)}`;
  }

  /** Valor de la base → centavos de la entidad. MySQL devuelve los `DECIMAL` como texto: `'19.99'` da 1999. */
  override convertToJSValue(valor: string | number | null | undefined): number | null | undefined {
    if (valor == null) return valor;
    const centavos = typeof valor === 'number' ? centavosDeMonto(valor) : centavosDeTexto(valor);
    if (centavos === null) throw new RangeError(`El valor ${valor} de la base no es un monto con dos decimales.`);
    return centavos;
  }

  /** Los cambios se detectan comparando el texto decimal, que siempre tiene dos decimales. */
  override compareAsType(): string {
    return 'string';
  }

  override get runtimeType(): string {
    return 'number';
  }

  override getColumnType(_prop: EntityProperty, platform: Platform): string {
    return platform.getDecimalTypeDeclarationSQL({ precision: PRECISION, scale: ESCALA });
  }
}

/** División de enteros con redondeo al entero más cercano; el medio redondea hacia arriba (decisiones, VENTA). */
function dividirRedondeando(numerador: bigint, denominador: bigint): number {
  return Number((numerador * 2n + denominador) / (denominador * 2n));
}

/** Centésimas de un porcentaje con hasta dos decimales: 10.5 da 1050. */
function centesimasDe(porcentaje: number): bigint {
  return BigInt(Math.round(porcentaje * 100));
}

/**
 * Porcentaje de un importe en centavos, redondeado al centavo; el medio centavo redondea hacia arriba (decisiones de
 * implementación, VENTA). Opera con enteros: el 10,5 % de 1999 centavos es 210.
 */
export function porcentajeDeCentavos(centavos: number, porcentaje: number): number {
  return dividirRedondeando(BigInt(centavos) * centesimasDe(porcentaje), 10_000n);
}

/**
 * Interés simple de un importe en centavos, redondeado al centavo: importe × tasa anual / 100 × días / 365. Con el 36 %,
 * $10.000 durante 10 días dan $98,63.
 */
export function interesDeCentavos(centavos: number, tasaAnual: number, dias: number): number {
  return dividirRedondeando(BigInt(centavos) * centesimasDe(tasaAnual) * BigInt(dias), 10_000n * 365n);
}

/**
 * IVA contenido en un importe en centavos que ya lo incluye, redondeado al centavo: importe × alícuota / (100 +
 * alícuota). Con el 21 %, $9.000 contienen $1.561,98.
 */
export function ivaContenidoEnCentavos(centavos: number, alicuota: number): number {
  const centesimas = centesimasDe(alicuota);
  return dividirRedondeando(BigInt(centavos) * centesimas, 10_000n + centesimas);
}
