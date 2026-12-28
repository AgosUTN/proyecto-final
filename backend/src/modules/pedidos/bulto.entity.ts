import { DecimalType } from '@mikro-orm/core';
import { Entity, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Pedido } from './pedido.entity';

/**
 * Paquete físico de un pedido (modelo de dominio, BULTO). Se agrega, modifica y quita mientras el pedido está
 * PENDIENTE_PREPARACION; después se conserva con él (decisiones de implementación, BULTO).
 */
@Entity()
export class Bulto extends BaseEntity {
  @ManyToOne(() => Pedido, { deleteRule: 'cascade' })
  pedido!: Pedido;

  @Property({ type: new DecimalType('number'), precision: 8, scale: 2 })
  pesoKg!: number;

  @Property({ type: new DecimalType('number'), precision: 8, scale: 2 })
  largoCm!: number;

  @Property({ type: new DecimalType('number'), precision: 8, scale: 2 })
  anchoCm!: number;

  @Property({ type: new DecimalType('number'), precision: 8, scale: 2 })
  altoCm!: number;

  /** Subtotal de las líneas que contiene, en centavos (RNS-ENV-09). */
  @Property({ type: MontoType })
  valorDeclarado!: number;

  /** Los informa el operador logístico; vacíos hasta la integración con Andreani. */
  @Property({ type: 'string', length: 100, nullable: true })
  codigoSeguimiento?: string | null;

  @Property({ type: 'string', length: 500, nullable: true })
  etiquetaUrl?: string | null;
}
