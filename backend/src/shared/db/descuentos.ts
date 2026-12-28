import { redondearPorcentaje } from '../porcentaje';

/**
 * Proveedor de descuentos: el módulo que administra las promociones (`DESCUENTO`) informa cuál rige para una variante
 * y una cantidad, sin que ventas lo conozca. Lo declara en su línea de `modules/index.ts` (`proveedorDescuentos`) y
 * `crearApp` lo registra, igual que los verificadores de uso (`shared/db/uso.ts`) y los manejadores de una venta
 * (`shared/db/eventos-venta.ts`). Sin proveedor registrado, ninguna línea tiene un descuento vigente.
 */

/** Línea por la que se consulta. El precio por unidad, en centavos: sirve para expresar un descuento de monto fijo. */
export interface ConsultaDescuento {
  varianteId: number;
  cantidad: number;
  precioUnitario: number;
}

/**
 * Descuento que rige para una línea. Se expresa como porcentaje de la línea, de 0 a 100 con hasta dos decimales,
 * porque así se guarda en `LINEA_VENTA.descuento_aplicado` (decisiones de implementación, LINEA_VENTA).
 */
export interface DescuentoVigente {
  /** Nombre de la promoción, para mostrarla a quien registra la venta. */
  nombre: string;
  porcentaje: number;
}

export interface ProveedorDescuentos {
  /** Módulo que lo declara; lo identifica en los logs y en los tests. */
  modulo: string;
  /**
   * Descuento vigente de cada línea consultada, en el mismo orden; `null` si ninguno le corresponde. Si varios
   * alcanzan a una línea, el proveedor elige cuál rige (RNS-DESC-07). Al registrar una venta se ejecuta dentro de su
   * transacción: `em()` devuelve su EntityManager.
   */
  vigentes(consultas: readonly ConsultaDescuento[]): Promise<(DescuentoVigente | null)[]>;
}

let proveedor: ProveedorDescuentos | null = null;

/** Registra el proveedor, que reemplaza al anterior. Devuelve la función que lo quita (la usan los tests). */
export function registrarProveedorDeDescuentos(nuevo: ProveedorDescuentos): () => void {
  proveedor = nuevo;
  return () => {
    if (proveedor === nuevo) proveedor = null;
  };
}

/** Descuento vigente de cada línea, en el mismo orden. Lo consulta el servicio de ventas. */
export async function descuentosVigentes(
  consultas: readonly ConsultaDescuento[],
): Promise<(DescuentoVigente | null)[]> {
  if (!proveedor || consultas.length === 0) return consultas.map(() => null);
  const vigentes = await proveedor.vigentes(consultas);
  return consultas.map((_, indice) => {
    const vigente = vigentes[indice];
    if (!vigente) return null;
    if (!(vigente.porcentaje >= 0 && vigente.porcentaje <= 100)) {
      throw new Error(`El módulo ${proveedor?.modulo} informó un descuento fuera de rango: ${vigente.porcentaje}.`);
    }
    const porcentaje = redondearPorcentaje(vigente.porcentaje);
    return porcentaje > 0 ? { nombre: vigente.nombre, porcentaje } : null;
  });
}
