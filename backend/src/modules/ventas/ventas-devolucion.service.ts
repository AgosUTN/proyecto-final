import { em } from '../../shared/db/orm';
import { saldoDeCuota, type Cuota } from './cuota.entity';
import { EstadoLineaVenta } from './linea-venta.entity';
import { EstadoVenta, lineasDe, type Venta } from './venta.entity';
import { llevaPedido } from './ventas.entrega';

/** Importe que una nota de crédito descuenta de una cuota, en centavos. */
export interface DescuentoDeCuota {
  cuotaId: number;
  importe: number;
}

/**
 * Cuotas con saldo de una venta, en el orden en que una nota de crédito las cancela: desde la última (decisiones de
 * implementación, CUOTA).
 */
export function cuotasPorDescontar(venta: Venta): Cuota[] {
  return venta.cuotas
    .getItems()
    .filter((cuota) => saldoDeCuota(cuota) > 0)
    .sort((a, b) => b.numeroCuota - a.numeroCuota);
}

/** Lo que el cliente adeuda de la venta, en centavos: lo que una nota cancela antes de reintegrar dinero. */
export function saldoPendienteDe(venta: Venta): number {
  return venta.cuotas.isInitialized() ? cuotasPorDescontar(venta).reduce((total, c) => total + saldoDeCuota(c), 0) : 0;
}

/**
 * Lo que una devolución modifica de su venta, por cualquiera de sus dos caminos: la nota de crédito parcial y el módulo
 * de devoluciones (decisiones de implementación, VENTA, CUOTA y DEVOLUCIÓN). Lo usan comprobantes y devoluciones dentro
 * de su transacción y con la venta bloqueada.
 */
export const ventasDevolucionService = {
  /**
   * Deja las líneas y la venta en el estado que corresponde a las unidades devueltas de cada línea (RNS-VENTA-05): las de
   * las notas directas y las de las devoluciones procesadas. Sin ninguna, la venta vuelve al estado en que se completó.
   */
  async actualizarEstados(venta: Venta, devueltas: ReadonlyMap<number, number>): Promise<void> {
    const lineas = lineasDe(venta);
    for (const linea of lineas) {
      const unidades = devueltas.get(linea.id) ?? 0;
      if (unidades === 0) linea.estado = EstadoLineaVenta.VIGENTE;
      else if (unidades < linea.cantidad) linea.estado = EstadoLineaVenta.DEVOLUCION_PARCIAL;
      else linea.estado = EstadoLineaVenta.DEVOLUCION_TOTAL;
    }
    if (lineas.every((linea) => linea.estado === EstadoLineaVenta.DEVOLUCION_TOTAL)) {
      venta.estado = EstadoVenta.DEVOLUCION_TOTAL;
    } else if (lineas.some((linea) => linea.estado !== EstadoLineaVenta.VIGENTE)) {
      venta.estado = EstadoVenta.DEVOLUCION_PARCIAL;
    } else if (venta.estado === EstadoVenta.DEVOLUCION_PARCIAL || venta.estado === EstadoVenta.DEVOLUCION_TOTAL) {
      venta.estado = llevaPedido(venta) ? EstadoVenta.COMPLETADA : EstadoVenta.ENTREGADA;
    }
    await em().flush();
  },

  /**
   * Cancela un importe de las cuotas con saldo de la venta, desde la última, y devuelve lo descontado de cada una para
   * poder revertirlo. Lo descontado se acredita a la cuota (`importe_acreditado`) sin figurar como cobrado: no entró
   * dinero. La cuota que queda sin saldo queda pagada, con la fecha del descuento (decisiones de implementación, CUOTA).
   */
  async descontarDeCuotas(venta: Venta, importe: number): Promise<DescuentoDeCuota[]> {
    const descuentos: DescuentoDeCuota[] = [];
    let resto = importe;
    for (const cuota of cuotasPorDescontar(venta)) {
      if (resto === 0) break;
      const descuento = Math.min(resto, saldoDeCuota(cuota));
      cuota.importeAcreditado += descuento;
      if (saldoDeCuota(cuota) === 0) cuota.fechaPago = new Date();
      descuentos.push({ cuotaId: cuota.id, importe: descuento });
      resto -= descuento;
    }
    await em().flush();
    return descuentos;
  },

  /** Deja sin efecto lo que una nota descontó de las cuotas: las que tenía saldadas vuelven a estar impagas. */
  async restituirCuotas(venta: Venta, descuentos: readonly DescuentoDeCuota[]): Promise<void> {
    for (const { cuotaId, importe } of descuentos) {
      const cuota = venta.cuotas.getItems().find((c) => c.id === cuotaId);
      if (!cuota) continue;
      cuota.importeAcreditado -= importe;
      cuota.fechaPago = null;
    }
    await em().flush();
  },
};
