import { em } from '../../shared/db/orm';

/**
 * Unidades reservadas de cada variante (RNS-MOV-07): las de las líneas vigentes de las ventas COMPLETADAS cuyo pedido
 * está PENDIENTE_PREPARACION o PREPARADO (decisiones de implementación, PEDIDO). Una variante sin reservas no figura.
 * Consulta las tablas sin cargar entidades, para que stock la use sin depender del módulo de ventas.
 */
export async function cantidadesReservadas(varianteIds: number[]): Promise<Map<number, number>> {
  const reservadas = new Map<number, number>();
  if (varianteIds.length === 0) return reservadas;
  const filas = (await em().getConnection().execute(
    `select l.variante_id as variante, sum(l.cantidad) as cantidad
       from linea_venta l
       join venta v on v.id = l.venta_id and v.estado = 'COMPLETADA'
       join pedido p on p.venta_id = v.id and p.estado in ('PENDIENTE_PREPARACION', 'PREPARADO')
      where l.estado = 'VIGENTE' and l.variante_id in (${varianteIds.map(() => '?').join(', ')})
      group by l.variante_id`,
    varianteIds,
  )) as { variante: number; cantidad: number | string }[];
  for (const fila of filas) reservadas.set(Number(fila.variante), Number(fila.cantidad));
  return reservadas;
}
