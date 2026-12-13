import { em } from '../../shared/db/orm';
import { saldoDeCuota, type Cuota } from './cuota.entity';
import { EstadoLineaVenta } from './linea-venta.entity';
import { EstadoVenta, lineasDe, type Venta } from './venta.entity';
import { llevaPedido } from './ventas.entrega';

/** Importe que una nota de crédito descuenta de una cuota, en centavos. */
interface DescuentoDeCuota {
  cuotaId: number;
  importe: number;
}

/** Cuotas sin cobrar de una venta mayorista, en el orden en que una nota las descuenta: la que vence primero, antes. */
export function cuotasPorDescontar(venta: Venta): Cuota[] {
  if (!venta.clienteMayorista) return [];
  return venta.cuotas
    .getItems()
    .filter((cuota) => saldoDeCuota(cuota) > 0)
    .sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento) || a.numeroCuota - b.numeroCuota);
}

/**
 * Lo que una nota de crédito parcial modifica de su venta (decisiones de implementación, VENTA y CUOTA). Lo usa
 * comprobantes al emitirla o anularla, dentro de su transacción y con la venta bloqueada.
 */
export const ventasDevolucionService = {
  /**
   * Deja las líneas y la venta en el estado que corresponde a las unidades devueltas de cada línea (RNS-VENTA-05). Sin
   * ninguna, la venta vuelve al estado en que se completó.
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
   * Descuenta un importe de las cuotas sin cobrar de una venta mayorista, de la que vence primero a la última, y
   * devuelve lo descontado de cada una. La cuota que queda sin saldo deja de estar impaga.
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
