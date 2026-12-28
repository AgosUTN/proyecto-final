import { em } from '../../shared/db/orm';

/** Unidades e importe, en centavos. */
export interface Porcion {
  unidades: number;
  importe: number;
}

/** Lo que ocupa cada camino de devolución en una línea de venta (decisiones de implementación, DEVOLUCIÓN). */
export interface OcupadoDeLinea {
  /** Notas de crédito parciales emitidas desde el detalle de la venta. */
  notas: Porcion;
  /** Devoluciones que no se rechazaron ni se procesaron. */
  enCurso: Porcion;
  /** Devoluciones procesadas, con su nota de crédito. */
  procesadas: Porcion;
}

/** Lo que ocupan los dos caminos de devolución en una venta: por línea y en el envío, en centavos. */
export interface OcupadoDeVenta {
  lineas: Map<number, OcupadoDeLinea>;
  envio: { notas: number; devoluciones: number };
  /** Importe de las devoluciones que todavía no tienen su nota de crédito: en curso o con la nota anulada. */
  comprometido: number;
}

const vacio = (): OcupadoDeLinea => ({
  notas: { unidades: 0, importe: 0 },
  enCurso: { unidades: 0, importe: 0 },
  procesadas: { unidades: 0, importe: 0 },
});

/** Ocupado de una línea, sin registros si no tiene. */
export function ocupadoDe(ocupado: OcupadoDeVenta, lineaId: number): OcupadoDeLinea {
  return ocupado.lineas.get(lineaId) ?? vacio();
}

/** Unidades e importe que ya no pueden devolverse por ningún camino: los tres, sumados. */
export function tomado(linea: OcupadoDeLinea): Porcion {
  return {
    unidades: linea.notas.unidades + linea.enCurso.unidades + linea.procesadas.unidades,
    importe: linea.notas.importe + linea.enCurso.importe + linea.procesadas.importe,
  };
}

/** Unidades ya devueltas de cada línea, por su id: las de las notas directas y las de las devoluciones procesadas. */
export function devueltasConfirmadas(ocupado: OcupadoDeVenta): Map<number, number> {
  const devueltas = new Map<number, number>();
  for (const [lineaId, linea] of ocupado.lineas) {
    devueltas.set(lineaId, linea.notas.unidades + linea.procesadas.unidades);
  }
  return devueltas;
}

/**
 * Cuenta única de lo devuelto de una venta por los dos caminos: las notas de crédito parciales y el módulo de
 * devoluciones. La usan la nota directa (comprobantes) y la solicitud (devoluciones), para que la misma unidad, el mismo
 * importe o el mismo envío no se devuelvan dos veces. Las devoluciones rechazadas no cuentan. Se lee de las tablas, sin
 * cargar entidades, para que ventas no dependa de esos módulos; corre dentro de la transacción en curso, que bloqueó la
 * venta.
 */
export async function ocupadoDeVenta(ventaId: number): Promise<OcupadoDeVenta> {
  const notas = (await em().execute(
    `select l.linea_venta_id as linea, sum(l.cantidad) as unidades, cast(round(sum(l.importe) * 100) as signed) as importe
       from linea_nota_credito l
       join nota_credito n on n.id = l.nota_id
       join comprobante c on c.id = n.comprobante_id
      where c.venta_id = ?
      group by l.linea_venta_id`,
    [ventaId],
  )) as { linea: number; unidades: number | string; importe: number | string }[];
  const devoluciones = (await em().execute(
    `select d.linea_venta_id as linea, d.estado = 'PROCESADA' as procesada, sum(d.cantidad_devuelta) as unidades,
            cast(round(sum(d.importe_reembolso) * 100) as signed) as importe
       from devolucion d
       join linea_venta l on l.id = d.linea_venta_id
      where l.venta_id = ? and d.estado not in ('RECHAZADA', 'RECHAZADA_EN_RECEPCION')
      group by d.linea_venta_id, d.estado = 'PROCESADA'`,
    [ventaId],
  )) as { linea: number; procesada: number | string; unidades: number | string; importe: number | string }[];
  const [envio] = (await em().execute(
    `select (select cast(coalesce(round(sum(n.importe_envio) * 100), 0) as signed)
               from nota_credito n join comprobante c on c.id = n.comprobante_id where c.venta_id = ?) as notas,
            (select cast(coalesce(round(sum(d.importe_envio_reembolsado) * 100), 0) as signed)
               from devolucion d join linea_venta l on l.id = d.linea_venta_id
              where l.venta_id = ? and d.estado not in ('RECHAZADA', 'RECHAZADA_EN_RECEPCION')) as devoluciones,
            (select cast(coalesce(round(sum(d.importe_reembolso + d.importe_envio_reembolsado) * 100), 0) as signed)
               from devolucion d join linea_venta l on l.id = d.linea_venta_id
              where l.venta_id = ? and d.comprobante_id is null
                and d.estado not in ('RECHAZADA', 'RECHAZADA_EN_RECEPCION')) as comprometido`,
    [ventaId, ventaId, ventaId],
  )) as { notas: number | string; devoluciones: number | string; comprometido: number | string }[];

  const lineas = new Map<number, OcupadoDeLinea>();
  const de = (linea: number) => {
    const actual = lineas.get(Number(linea)) ?? vacio();
    lineas.set(Number(linea), actual);
    return actual;
  };
  for (const fila of notas) de(fila.linea).notas = { unidades: Number(fila.unidades), importe: Number(fila.importe) };
  for (const fila of devoluciones) {
    const porcion = { unidades: Number(fila.unidades), importe: Number(fila.importe) };
    if (Number(fila.procesada)) de(fila.linea).procesadas = porcion;
    else de(fila.linea).enCurso = porcion;
  }
  return {
    lineas,
    envio: { notas: Number(envio?.notas ?? 0), devoluciones: Number(envio?.devoluciones ?? 0) },
    comprometido: Number(envio?.comprometido ?? 0),
  };
}
