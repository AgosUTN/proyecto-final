import type { Opt } from '@mikro-orm/core';
import { Entity, OneToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { ProductoVariante } from '../productos/producto-variante.entity';

/**
 * Stock disponible de una variante (modelo de dominio, STOCK_DISPONIBLE). Hay exactamente uno por variante (RNS-MOV-09).
 * `cantidad_reservada` y `cantidad_pendiente` son derivados (RNS-MOV-07) y no se almacenan. Los movimientos que lo
 * actualizan se incorporan con la feature de stock.
 */
@Entity()
export class StockDisponible extends BaseEntity {
  @OneToOne(() => ProductoVariante, { owner: true, unique: true })
  variante!: ProductoVariante;

  /** Nunca es negativo (RNS-MOV-02). */
  @Property({ type: 'integer', default: 0 })
  cantidadDisponible: number & Opt = 0;

  @Property({ type: 'datetime' })
  ultimaActualizacion: Date & Opt = new Date();
}
