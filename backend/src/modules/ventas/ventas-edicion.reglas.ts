import { TipoAutorizacion, TipoComprobante } from '../comprobantes/comprobante.entity';
import { ERRORES } from './ventas.errors';
import { cobradoDeCuota } from './cuota.entity';
import { EstadoFacturacion, EstadoVenta, type Venta } from './venta.entity';
import { type ImpedimentosExternos, impedimentosDe } from './ventas-edicion.externos';
import { llevaPedido } from './ventas.entrega';

/** Plazo para editar una venta cobrada: 72 horas desde que se completó (decisiones de implementación, VENTA). */
export const PLAZO_EDICION_MS = 72 * 60 * 60 * 1000;

/** Por qué una venta no admite una edición. */
export enum MotivoNoEditable {
  FACTURADA = 'FACTURADA',
  FACTURA_PENDIENTE = 'FACTURA_PENDIENTE',
  CANCELADA = 'CANCELADA',
  CON_DEVOLUCIONES = 'CON_DEVOLUCIONES',
  DEVOLUCION_EN_CURSO = 'DEVOLUCION_EN_CURSO',
  CON_NOTA_DE_CREDITO = 'CON_NOTA_DE_CREDITO',
  PEDIDO_DESPACHADO = 'PEDIDO_DESPACHADO',
  PEDIDO_ENTREGADO = 'PEDIDO_ENTREGADO',
  COBRO_EN_PROCESO = 'COBRO_EN_PROCESO',
  PLAZO_VENCIDO = 'PLAZO_VENCIDO',
}

/** Error con el que responde la edición de una venta que no la admite. */
export const ERROR_DE_EDICION = {
  [MotivoNoEditable.FACTURADA]: ERRORES.EDICION_FACTURADA,
  [MotivoNoEditable.FACTURA_PENDIENTE]: ERRORES.EDICION_FACTURA_PENDIENTE,
  [MotivoNoEditable.CANCELADA]: ERRORES.EDICION_CANCELADA,
  [MotivoNoEditable.CON_DEVOLUCIONES]: ERRORES.EDICION_CON_DEVOLUCIONES,
  [MotivoNoEditable.DEVOLUCION_EN_CURSO]: ERRORES.EDICION_DEVOLUCION_EN_CURSO,
  [MotivoNoEditable.CON_NOTA_DE_CREDITO]: ERRORES.EDICION_CON_NOTA_DE_CREDITO,
  [MotivoNoEditable.PEDIDO_DESPACHADO]: ERRORES.EDICION_PEDIDO_DESPACHADO,
  [MotivoNoEditable.PEDIDO_ENTREGADO]: ERRORES.EDICION_PEDIDO_ENTREGADO,
  [MotivoNoEditable.COBRO_EN_PROCESO]: ERRORES.COBRO_EN_PROCESO,
  [MotivoNoEditable.PLAZO_VENCIDO]: ERRORES.EDICION_PLAZO_VENCIDO,
} as const;

export interface SituacionDeEdicion {
  /** `null` si la venta se puede editar. */
  motivo: MotivoNoEditable | null;
  /** Vencimiento del plazo de una venta cobrada que se puede editar. */
  hasta: Date | null;
}

/** Momento en que se completó la venta; en una anterior al atributo, el de su pago o, sin él, el de la venta. */
function completadaEl(venta: Venta): Date {
  const pago = venta.clienteMayorista ? null : venta.cuotas.getItems().find((cuota) => cuota.fechaPago)?.fechaPago;
  return venta.fechaCompletada ?? pago ?? venta.fechaVenta;
}

/**
 * Si una venta admite una edición y hasta cuándo (decisiones de implementación, VENTA). Requiere sus cuotas, sus
 * comprobantes y su canal cargados, y los impedimentos de otros módulos leídos (`cargarImpedimentos`). No considera el
 * permiso de quien la consulta.
 */
export function situacionDeEdicion(
  venta: Venta,
  ahora = new Date(),
  externos: ImpedimentosExternos = impedimentosDe(venta),
): SituacionDeEdicion {
  const no = (motivo: MotivoNoEditable): SituacionDeEdicion => ({ motivo, hasta: null });

  if (venta.estado === EstadoVenta.CANCELADA) return no(MotivoNoEditable.CANCELADA);
  if (venta.estado === EstadoVenta.DEVOLUCION_PARCIAL || venta.estado === EstadoVenta.DEVOLUCION_TOTAL) {
    return no(MotivoNoEditable.CON_DEVOLUCIONES);
  }
  // La edición cambiaría las unidades que la devolución ya tomó
  if (externos.devolucionEnCurso) return no(MotivoNoEditable.DEVOLUCION_EN_CURSO);
  // El pedido ya salió: lo que la venta cambie no llega al paquete
  if (externos.estadoPedido === 'DESPACHADO' || externos.estadoPedido === 'NO_ENTREGADO') {
    return no(MotivoNoEditable.PEDIDO_DESPACHADO);
  }
  if (externos.estadoPedido === 'ENTREGADO') return no(MotivoNoEditable.PEDIDO_ENTREGADO);
  if (venta.estadoFacturacion === EstadoFacturacion.FACTURADA) {
    const pendiente = venta.comprobantes
      .getItems()
      .some((c) => c.tipo === TipoComprobante.FACTURA && c.tipoAutorizacion === TipoAutorizacion.SIN_AUTORIZACION);
    return no(pendiente ? MotivoNoEditable.FACTURA_PENDIENTE : MotivoNoEditable.FACTURADA);
  }
  // El ajuste sobre el ticket ya modificó lo que pagó el cliente
  if (venta.comprobantes.getItems().some((c) => c.tipo === TipoComprobante.NOTA_CREDITO)) {
    return no(MotivoNoEditable.CON_NOTA_DE_CREDITO);
  }
  if (venta.estado === EstadoVenta.PENDIENTE) {
    const enProceso = venta.cuotas.getItems().some((cuota) => cuota.referenciaPagoExterna && !cuota.fechaPago);
    return enProceso ? no(MotivoNoEditable.COBRO_EN_PROCESO) : { motivo: null, hasta: null };
  }
  // Como la cancelación (RNS-VENTA-16): con el pedido entregado, la venta solo se revierte con una devolución
  if (venta.estado === EstadoVenta.ENTREGADA && llevaPedido(venta)) return no(MotivoNoEditable.PEDIDO_ENTREGADO);

  const hasta = new Date(completadaEl(venta).getTime() + PLAZO_EDICION_MS);
  return ahora > hasta ? no(MotivoNoEditable.PLAZO_VENCIDO) : { motivo: null, hasta };
}

/**
 * Importe de las cuotas pagadas menos lo que se cobró de ellas, en centavos: positivo, resta cobrarlo; negativo, resta
 * devolverlo. Solo una edición posterior al cobro lo hace distinto de 0.
 */
export function diferenciaDeCobro(venta: Venta): number {
  if (venta.estado === EstadoVenta.CANCELADA) return 0;
  return venta.cuotas
    .getItems()
    .filter((cuota) => cuota.fechaPago)
    .reduce((total, cuota) => total + cuota.importe - cuota.importeAcreditado - cobradoDeCuota(cuota), 0);
}
