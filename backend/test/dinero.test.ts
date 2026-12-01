import type { EntityProperty } from '@mikro-orm/core';
import { MySqlPlatform } from '@mikro-orm/mysql';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { centavosAMonto, MONTO_MAXIMO, montoACentavos, montoSchema, MontoType } from '../src/shared/dinero';
import { camposDeZod } from '../src/shared/http/validar';
import { porcentajeSchema } from '../src/shared/porcentaje';

/** Códigos por campo que devuelve `validar` para un body con un único campo validado con `esquema`. */
function codigos(esquema: z.ZodType, valor: unknown): Record<string, string> {
  const body = { importe: valor };
  const resultado = z.object({ importe: esquema }).safeParse(body);
  return resultado.success ? {} : camposDeZod(resultado.error, body, 'body');
}

/**
 * Montos con dos decimales cuyo producto por 100 no es entero en punto flotante. En el último, cerca del máximo de
 * DECIMAL(12,2), el error es de 1,2e-4: una tolerancia fija como la de los porcentajes (1e-6) lo rechazaría.
 */
const IMPRECISOS: [monto: number, centavos: number][] = [
  [19.99, 1999],
  [0.07, 7],
  [0.29, 29],
  [1.15, 115],
  [4.35, 435],
  [1.1, 110],
  [9999999999.97, 999999999997],
];

describe('montoSchema', () => {
  it('acepta montos de 0 al máximo de DECIMAL(12,2), con hasta dos decimales', () => {
    for (const monto of [0, 1, 10.5, 1234.56, MONTO_MAXIMO]) expect(montoSchema.safeParse(monto).success).toBe(true);
    expect(MONTO_MAXIMO).toBe(9999999999.99);
  });

  it('acepta montos que en punto flotante no multiplican exacto por 100', () => {
    for (const [monto] of IMPRECISOS) {
      expect(Number.isInteger(monto * 100)).toBe(false);
      expect(codigos(montoSchema, monto)).toEqual({});
    }
  });

  it('rechaza más de dos decimales con FORMATO_INVALIDO', () => {
    for (const monto of [1.234, 0.001, 1.005, 0.1 + 0.2]) {
      expect(codigos(montoSchema, monto)).toEqual({ importe: 'FORMATO_INVALIDO' });
    }
  });

  it('rechaza los valores fuera de DECIMAL(12,2) y los negativos con FUERA_DE_RANGO', () => {
    for (const monto of [-0.01, -1, 10_000_000_000, 9999999999.991]) {
      expect(codigos(montoSchema, monto)).toEqual({ importe: 'FUERA_DE_RANGO' });
    }
  });

  it('da los mismos códigos por campo que porcentajeSchema', () => {
    for (const valor of [undefined, null, '10', true, 1.234, -1, 10_000_000_000]) {
      expect(codigos(montoSchema, valor)).toEqual(codigos(porcentajeSchema, valor));
    }
    expect(codigos(montoSchema, undefined)).toEqual({ importe: 'REQUERIDO' });
    expect(codigos(montoSchema, '10')).toEqual({ importe: 'FORMATO_INVALIDO' });
  });
});

describe('montoACentavos y centavosAMonto', () => {
  it('convierten sin errores de punto flotante', () => {
    expect(Math.trunc(19.99 * 100)).toBe(1998);
    for (const [monto, centavos] of IMPRECISOS) {
      expect(montoACentavos(monto)).toBe(centavos);
      expect(centavosAMonto(centavos)).toBe(monto);
    }
  });

  it('convierten enteros, un decimal y cero', () => {
    expect(montoACentavos(0)).toBe(0);
    expect(montoACentavos(10)).toBe(1000);
    expect(montoACentavos(10.5)).toBe(1050);
    expect(centavosAMonto(1050)).toBe(10.5);
    expect(montoACentavos(-19.99)).toBe(-1999);
  });

  it('ida y vuelta exactas en los extremos de DECIMAL(12,2)', () => {
    const extremos = [
      ...Array.from({ length: 100_000 }, (_, i) => i),
      ...Array.from({ length: 100_000 }, (_, i) => 999_999_999_999 - i),
    ];
    const fallas = extremos.filter((centavos) => {
      // El monto tiene que ser el mismo número que se obtiene al leer el decimal escrito, como hace JSON.parse
      const decimal = `${(centavos - (centavos % 100)) / 100}.${String(centavos % 100).padStart(2, '0')}`;
      const monto = centavosAMonto(centavos);
      return monto !== Number(decimal) || montoACentavos(monto) !== centavos;
    });
    expect(fallas).toEqual([]);
  });

  it('montoACentavos rechaza más de dos decimales en lugar de redondear', () => {
    for (const valor of [1.234, 1.005, 0.1 + 0.2, Number.NaN, Number.POSITIVE_INFINITY, 1e21]) {
      expect(() => montoACentavos(valor)).toThrow(RangeError);
    }
  });

  it('centavosAMonto rechaza valores que no son enteros seguros', () => {
    for (const valor of [19.5, Number.NaN, 2 ** 53]) expect(() => centavosAMonto(valor)).toThrow(RangeError);
  });
});

describe('MontoType', () => {
  const tipo = new MontoType();
  const plataforma = new MySqlPlatform();

  it('declara la columna como DECIMAL(12,2)', () => {
    expect(tipo.getColumnType({} as EntityProperty, plataforma)).toBe('numeric(12,2)');
    expect(tipo.runtimeType).toBe('number');
  });

  it('guarda los centavos como texto decimal con dos decimales', () => {
    expect(tipo.convertToDatabaseValue(1999)).toBe('19.99');
    expect(tipo.convertToDatabaseValue(7)).toBe('0.07');
    expect(tipo.convertToDatabaseValue(100)).toBe('1.00');
    expect(tipo.convertToDatabaseValue(0)).toBe('0.00');
    expect(tipo.convertToDatabaseValue(-1999)).toBe('-19.99');
    expect(tipo.convertToDatabaseValue(999_999_999_999)).toBe('9999999999.99');
    expect(tipo.convertToDatabaseValue(null)).toBeNull();
  });

  it('rechaza al guardar un importe que no entra en DECIMAL(12,2) o no está en centavos', () => {
    for (const valor of [1_000_000_000_000, -1_000_000_000_000, 19.5]) {
      expect(() => tipo.convertToDatabaseValue(valor)).toThrow(RangeError);
    }
  });

  it('lee el texto decimal de MySQL como centavos', () => {
    expect(tipo.convertToJSValue('19.99')).toBe(1999);
    expect(tipo.convertToJSValue('0.07')).toBe(7);
    expect(tipo.convertToJSValue('0.00')).toBe(0);
    expect(tipo.convertToJSValue('-19.99')).toBe(-1999);
    expect(tipo.convertToJSValue('9999999999.99')).toBe(999_999_999_999);
    expect(tipo.convertToJSValue(19.99)).toBe(1999);
    expect(tipo.convertToJSValue(null)).toBeNull();
    expect(() => tipo.convertToJSValue('1.234')).toThrow(RangeError);
  });
});
