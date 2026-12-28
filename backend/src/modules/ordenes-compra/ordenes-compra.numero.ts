import { em } from '../../shared/db/orm';

/** Número de una orden de compra: `OC-2026-0001`. El correlativo lleva al menos cuatro dígitos. */
export function numeroDeOrden(anio: number, correlativo: number): string {
  return `OC-${anio}-${String(correlativo).padStart(4, '0')}`;
}

/**
 * Número siguiente para una orden emitida en ese año: el correlativo más alto del año más uno, o 0001 si es la primera
 * (decisiones de implementación, ORDEN_COMPRA). Se compara como número, para que `OC-2026-10000` siga a `OC-2026-9999`.
 *
 * No bloquea: dos altas simultáneas pueden obtener el mismo número. El índice único de `numero_orden` rechaza la
 * segunda, y el alta la reintenta en una transacción nueva, que ya ve la primera (`ordenes-compra.service.ts`).
 */
export async function siguienteNumeroDeOrden(anio: number): Promise<string> {
  const prefijo = `OC-${anio}-`;
  // em().execute corre dentro de la transacción del alta, si la hay
  const [fila] = (await em().execute(
    `select coalesce(max(cast(substring(numero_orden, ?) as unsigned)), 0) as ultimo
       from orden_compra
      where numero_orden like ?`,
    [prefijo.length + 1, `${prefijo}%`],
  )) as { ultimo: number | string }[];
  return numeroDeOrden(anio, Number(fila?.ultimo ?? 0) + 1);
}
