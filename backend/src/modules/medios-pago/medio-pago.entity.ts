import { DecimalType } from '@mikro-orm/core';
import { Entity, Enum, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';

/** Medios de pago del sistema (RNS-MPG-01; modelo de dominio, MEDIO_PAGO.nombre). La lista es fija. */
export enum NombreMedioPago {
  EFECTIVO = 'EFECTIVO',
  DEBITO = 'DEBITO',
  CREDITO = 'CREDITO',
  TRANSFERENCIA = 'TRANSFERENCIA',
}

/**
 * Catálogo de medios de pago (modelo de dominio, MEDIO_PAGO). Hay una fila por medio, creada al arrancar; solo se
 * editan la comisión y el indicador de procesamiento.
 */
@Entity()
export class MedioPago extends BaseEntity {
  @Enum({ items: () => NombreMedioPago, unique: true })
  nombre!: NombreMedioPago;

  /** Si el cobro necesita una conciliación posterior. */
  @Property({ type: 'boolean' })
  requiereProcesamiento!: boolean;

  /** Comisión informativa del medio (RNS-MPG-02): no se descuenta de ninguna venta. */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  comisionPorcentaje!: number;
}
