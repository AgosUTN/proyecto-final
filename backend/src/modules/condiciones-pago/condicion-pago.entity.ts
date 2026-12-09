import type { Opt } from '@mikro-orm/core';
import { Entity, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';

/**
 * Plan de pago acordado con un proveedor: cantidad de cuotas y sus vencimientos (modelo de dominio, CONDICION_PAGO).
 * No se elimina: se desactiva desde el formulario (decisiones de implementación, CONDICION_PAGO, «Baja»). Se audita.
 */
@Entity()
@Auditada('CONDICION_PAGO')
export class CondicionPago extends BaseEntity {
  /** Único entre las condiciones, sin distinguir mayúsculas ni tildes (intercalación de MySQL). */
  @Property({ length: 100, unique: true })
  nombre!: string;

  /** De 1 a 36. */
  @Property({ type: 'integer' })
  cantidadCuotas!: number;

  /** Días desde la emisión de la factura hasta el vencimiento de la primera cuota, de 0 a 365. */
  @Property({ type: 'integer' })
  diasPrimeraCuota!: number;

  /** De 1 a 365 si hay más de una cuota; 0 con una sola cuota. */
  @Property({ type: 'integer' })
  diasEntreCuotas!: number;

  /** Una condición inactiva no se elige en órdenes nuevas, en facturas sin orden ni como habitual de un proveedor. */
  @Property({ type: 'boolean', default: true })
  activo: boolean & Opt = true;
}
