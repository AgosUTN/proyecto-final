import type { Opt } from '@mikro-orm/core';
import { Entity, ManyToOne, Property, Unique } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Venta } from './venta.entity';

/**
 * Vencimiento pactado de una venta (modelo de dominio, CUOTA). Una venta de contado tiene una sola (RNS-CUO-06). Que
 * esté pagada o vencida se deduce de sus fechas y no se guarda (RNS-CUO-04).
 */
@Entity()
@Unique({ properties: ['venta', 'numeroCuota'] })
export class Cuota extends BaseEntity {
  @ManyToOne(() => Venta)
  venta!: Venta;

  /** Desde 1, sin repetir dentro de la venta. */
  @Property({ type: 'integer' })
  numeroCuota!: number;

  /** En centavos. La suma de las cuotas es el total de la venta (RNS-CUO-02). */
  @Property({ type: MontoType })
  importe!: number;

  /**
   * Lo cobrado de la cuota, en centavos (decisiones de implementación, CUOTA). Un cobro parcial lo acumula sin registrar
   * la fecha de pago (CUU7.5, camino 1.a); al alcanzar el importe, la cuota queda pagada.
   */
  @Property({ type: MontoType, default: 0 })
  importeCobrado: number & Opt = 0;

  /** Fecha sin hora, como `2026-12-31`. */
  @Property({ type: 'date' })
  fechaVencimiento!: string;

  /** Se registra al confirmarse el cobro (RNS-CUO-06). */
  @Property({ type: 'datetime', nullable: true })
  fechaPago?: Date | null;

  /** Referencia de la transacción informada por el procesador de pagos (RNS-CUO-05). */
  @Property({ type: 'string', length: 100, nullable: true })
  referenciaPagoExterna?: string | null;

  /**
   * Contenido del código QR del cobro en proceso, para volver a mostrarlo: el procesador de pagos lo informa solo al
   * crear el cobro (decisiones de implementación, CUOTA). Se borra cuando el cobro se resuelve.
   */
  @Property({ type: 'string', length: 1000, nullable: true })
  codigoQrCobro?: string | null;

  /** Momento en que vence el cobro en proceso. Se borra junto con su código. */
  @Property({ type: 'datetime', nullable: true })
  vencimientoCobro?: Date | null;
}

/**
 * Saldo pendiente de una cuota, en centavos (RNS-CUO-04): la cuota con fecha de pago no adeuda nada, aunque se haya
 * pagado antes de que existiera `importe_cobrado`.
 */
export function saldoDeCuota(cuota: Pick<Cuota, 'importe' | 'importeCobrado' | 'fechaPago'>): number {
  return cuota.fechaPago ? 0 : cuota.importe - cuota.importeCobrado;
}
