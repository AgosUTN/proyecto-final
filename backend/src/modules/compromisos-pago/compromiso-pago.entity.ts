import { DecimalType } from '@mikro-orm/core';
import { Entity, Enum, Index, ManyToOne, Property, Unique } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { ComprobanteProveedor } from '../comprobantes-proveedor/comprobante-proveedor.entity';

/** Estados que se guardan. VENCIDO se infiere (decisiones de implementación, COMPROMISO_PAGO). */
export enum EstadoCompromisoPago {
  PENDIENTE = 'PENDIENTE',
  PAGADO = 'PAGADO',
  EN_RECLAMO = 'EN_RECLAMO',
}

/**
 * Cuota de la deuda con un proveedor por una factura (modelo de dominio, COMPROMISO_PAGO). Nace al imputarse la
 * factura, se paga una sola vez y por el total, y se elimina si la factura se anula. Su interés por mora, su pendiente y
 * su vencimiento se calculan al consultarlo. Se audita (RNS-AUD-02).
 */
@Entity()
@Auditada('COMPROMISO_PAGO')
@Unique({ properties: ['factura', 'numeroCuota'] })
@Index({ properties: ['estado', 'fechaVencimiento'] })
export class CompromisoPago extends BaseEntity {
  /** De 1 a la cantidad de cuotas de la factura. */
  @Property({ type: 'integer' })
  numeroCuota!: number;

  /** Importe de la cuota, en centavos. */
  @Property({ type: MontoType })
  montoTotal!: number;

  /** Día calendario de Argentina (`2026-12-12`). */
  @Property({ type: 'date' })
  fechaVencimiento!: string;

  /** Días desde la emisión de la factura. */
  @Property({ type: 'integer' })
  plazoPagoDias!: number;

  /** Porcentaje anual, copiado de la factura (RNS-CPG-05). */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  tasaInteresMoraAnual!: number;

  @Enum({ items: () => EstadoCompromisoPago })
  estado!: EstadoCompromisoPago;

  /** Solo mientras está EN_RECLAMO (RNS-CPG-06). */
  @Property({ type: 'text', nullable: true })
  motivoReclamo?: string | null;

  @ManyToOne(() => ComprobanteProveedor, { deleteRule: 'restrict' })
  factura!: ComprobanteProveedor;
}
