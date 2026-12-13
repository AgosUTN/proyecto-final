import type { Opt } from '@mikro-orm/core';
import { Entity, ManyToOne, Property, Unique } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { OrdenCompra } from './orden-compra.entity';

/**
 * Ítem de una orden de compra (modelo de dominio, LINEA_ORDEN_COMPRA). Entidad débil de la orden. Una variante aparece
 * una sola vez por orden y la línea no lleva fecha de entrega: rige la de la cabecera. Las cantidades consumida,
 * facturada y pendiente se calculan en `ordenes-compra.cantidades.ts`.
 */
@Entity()
@Unique({ properties: ['orden', 'variante'] })
export class LineaOrdenCompra extends BaseEntity {
  @ManyToOne(() => OrdenCompra, { deleteRule: 'cascade' })
  orden!: OrdenCompra;

  @ManyToOne(() => ProductoVariante, { deleteRule: 'restrict' })
  variante!: ProductoVariante;

  /** Entero mayor que 0. */
  @Property({ type: 'integer' })
  cantidadSolicitada!: number;

  /**
   * Unidades conformes o aceptadas de las recepciones registradas (decisiones de implementación, ORDEN_COMPRA). La
   * acumula el registro de cada recepción; nace en 0.
   */
  @Property({ type: 'integer', default: 0 })
  cantidadRecibidaTotal: number & Opt = 0;

  /** Precio por unidad, en centavos: se precarga con el costo vigente y quien carga la orden puede cambiarlo. */
  @Property({ type: MontoType })
  precioUnitario!: number;

  /** Cantidad solicitada por precio unitario, en centavos. */
  @Property({ type: MontoType })
  subtotal!: number;
}
