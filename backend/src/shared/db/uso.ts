/**
 * Verificadores de uso (convenciones, sección 7.2): deciden si un maestro está utilizado, es decir, si otro módulo tiene
 * registros que lo referencian. El módulo dueño del maestro consulta `estaEnUso` al darlo de baja, sin conocer a los
 * módulos que lo usan: cada uno declara sus verificadores en su línea de `modules/index.ts` y `crearApp` los registra.
 * Así, por ejemplo, ventas se conecta con productos sin que productos importe a ventas.
 */

/** Maestros cuya baja depende de que otros módulos los usen. */
export type RecursoVerificable = 'producto' | 'variante' | 'proveedor' | 'categoria' | 'cliente-mayorista';

export interface VerificadorUso {
  recurso: RecursoVerificable;
  /** Módulo que declara el uso; identifica al verificador en los logs y en los tests. */
  modulo: string;
  /** Si el módulo tiene al menos un registro que referencia al recurso con ese id. */
  enUso(id: number): Promise<boolean>;
}

const registrados = new Set<VerificadorUso>();

/** Registra un verificador. Devuelve la función que lo quita (la usan los tests). */
export function registrarVerificadorDeUso(verificador: VerificadorUso): () => void {
  registrados.add(verificador);
  return () => registrados.delete(verificador);
}

/** Registra los verificadores de todos los módulos, sin duplicar los que ya estaban. */
export function registrarVerificadoresDeUso(verificadores: readonly VerificadorUso[]): void {
  for (const verificador of verificadores) registrados.add(verificador);
}

/** Si algún módulo usa el recurso. Sin verificadores registrados para ese recurso, no está en uso. */
export async function estaEnUso(recurso: RecursoVerificable, id: number): Promise<boolean> {
  for (const verificador of registrados) {
    if (verificador.recurso === recurso && (await verificador.enUso(id))) return true;
  }
  return false;
}
