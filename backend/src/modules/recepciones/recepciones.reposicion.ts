/**
 * Remitos de reposición (decisiones de implementación, COMPROBANTE_PROVEEDOR): las unidades que un remito repone,
 * liberadas por ESPERAR_REPOSICION en uno anterior de la misma línea de orden, ya se facturaron con el primero. El
 * sistema no registra cuáles repone cada remito: lo acota entre un máximo, lo liberado antes, y un mínimo, lo que la
 * suma de los remitos excede a la cantidad solicitada.
 */

/** Lo que declaró un remito de una línea de orden. */
export interface RemitoDeLinea {
  recepcionId: number;
  declarado: number;
  /** Lo que, como máximo, repone de los remitos anteriores de la línea. */
  reponeMaximo: number;
  /** Lo que, con seguridad, reponen entre todos los remitos de la línea. El mismo valor en cada uno. */
  repuestoEnLinea: number;
}

/** Cantidad por facturar de un conjunto de remitos: la línea está cubierta con cualquier valor entre ambos. */
export interface RangoFacturable {
  minimo: number;
  maximo: number;
}

/** Remitos de una línea de orden, en orden de registro, con lo que puede reponer cada uno. */
export function repartoDeReposiciones(
  remitos: readonly { recepcionId: number; declarado: number; liberado: number }[],
  solicitada: number,
): RemitoDeLinea[] {
  const declarado = remitos.reduce((total, remito) => total + remito.declarado, 0);
  const liberado = remitos.reduce((total, remito) => total + remito.liberado, 0);
  const repuestoEnLinea = Math.min(liberado, Math.max(declarado - solicitada, 0));
  let liberadoAntes = 0;
  return remitos.map((remito) => {
    const reponeMaximo = Math.min(liberadoAntes, remito.declarado);
    liberadoAntes += remito.liberado;
    return { recepcionId: remito.recepcionId, declarado: remito.declarado, reponeMaximo, repuestoEnLinea };
  });
}

/**
 * Cantidad por facturar de los remitos de la línea que pertenecen a un grupo. El mínimo descuenta todo lo que pueden
 * reponer; el máximo, solo lo que no pudo reponer un remito ajeno al grupo.
 */
export function rangoFacturable(remitos: readonly RemitoDeLinea[], delGrupo: ReadonlySet<number>): RangoFacturable {
  const propios = remitos.filter((remito) => delGrupo.has(remito.recepcionId));
  const suma = (lista: readonly RemitoDeLinea[], campo: 'declarado' | 'reponeMaximo') =>
    lista.reduce((total, remito) => total + remito[campo], 0);
  const declarado = suma(propios, 'declarado');
  const ajeno = suma(
    remitos.filter((remito) => !delGrupo.has(remito.recepcionId)),
    'reponeMaximo',
  );
  const repuesto = Math.max((remitos[0]?.repuestoEnLinea ?? 0) - ajeno, 0);
  const repone = suma(propios, 'reponeMaximo');
  return { minimo: declarado - repone, maximo: declarado - Math.min(repuesto, repone) };
}
