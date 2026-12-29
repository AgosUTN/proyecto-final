import { em } from '../../shared/db/orm';
import type { Venta } from './venta.entity';
import { devueltasConfirmadas, ocupadoDeVenta } from './ventas-devueltas';

/**
 * Datos de otros módulos que informa el detalle de una venta (decisiones de implementación, VENTA, «Edición»): el estado
 * y la entrega de su pedido, si tiene devoluciones en curso y las unidades devueltas. Los dos primeros impiden editarla.
 * Se leen de las tablas, sin cargar entidades, para que ventas no dependa de pedidos ni de devoluciones. Pedidos y
 * devoluciones vuelven a controlarlos al guardar la edición, con sus registros bloqueados (manejadores de `EDITADA`).
 */
export interface ImpedimentosExternos {
  /** Estado del pedido de la venta, o `null` si no tiene. */
  estadoPedido: string | null;
  /**
   * Entrega que registró el pedido o, en la compra de la tienda online que se retira en el local, su retiro; desde ella
   * corre el plazo de arrepentimiento.
   */
  entregaDelPedido: Date | null;
  /** Si alguna línea tiene una devolución que no se rechazó ni se procesó. */
  devolucionEnCurso: boolean;
  /** Unidades devueltas de cada línea por los dos caminos; `null` si no se leyeron. */
  devueltas: Map<number, number> | null;
}

const cargados = new WeakMap<Venta, ImpedimentosExternos>();

/** Lee los impedimentos de la venta y los deja disponibles para su detalle. */
export async function cargarImpedimentos(venta: Venta): Promise<ImpedimentosExternos> {
  // em().execute corre dentro de la transacción en curso, si la hay
  const [fila] = (await em().execute(
    `select (select p.estado from pedido p where p.venta_id = ?) as estado_pedido,
            coalesce((select p.fecha_entrega from pedido p where p.venta_id = ?),
                     (select c.fecha_retiro from compra_tiendanube c where c.venta_id = ?)) as fecha_entrega,
            exists(select 1 from devolucion d join linea_venta l on l.id = d.linea_venta_id
                    where l.venta_id = ? and d.estado not in ('RECHAZADA', 'RECHAZADA_EN_RECEPCION', 'PROCESADA'))
              as devolucion_en_curso`,
    [venta.id, venta.id, venta.id, venta.id],
  )) as { estado_pedido: string | null; fecha_entrega: Date | string | null; devolucion_en_curso: number | string }[];
  const impedimentos = {
    estadoPedido: fila?.estado_pedido ?? null,
    entregaDelPedido: fila?.fecha_entrega ? new Date(fila.fecha_entrega) : null,
    devolucionEnCurso: Number(fila?.devolucion_en_curso ?? 0) > 0,
    devueltas: devueltasConfirmadas(await ocupadoDeVenta(venta.id)),
  };
  cargados.set(venta, impedimentos);
  return impedimentos;
}

/** Entrega que registró el pedido de la venta o el retiro de la compra de la tienda online; `null` si no la tiene. */
export async function entregaRegistrada(ventaId: number): Promise<Date | null> {
  const [fila] = (await em().execute(
    `select coalesce((select p.fecha_entrega from pedido p where p.venta_id = ?),
                     (select c.fecha_retiro from compra_tiendanube c where c.venta_id = ?)) as fecha_entrega`,
    [ventaId, ventaId],
  )) as { fecha_entrega: Date | string | null }[];
  return fila?.fecha_entrega ? new Date(fila.fecha_entrega) : null;
}

/** Impedimentos ya leídos de la venta; sin leer, ninguno. */
export function impedimentosDe(venta: Venta): ImpedimentosExternos {
  return cargados.get(venta) ?? { estadoPedido: null, entregaDelPedido: null, devolucionEnCurso: false, devueltas: null };
}
