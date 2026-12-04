import { Entity, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Producto } from './producto.entity';

/**
 * Precio de venta de un producto desde una fecha (modelo de dominio, PRODUCTO_PRECIO). Lo comparten todas sus variantes
 * (RNS-STK-15/16). El vigente es el más reciente que no sea posterior al momento de consulta (RNS-STK-18).
 */
@Entity()
export class ProductoPrecio extends BaseEntity {
  @ManyToOne(() => Producto)
  producto!: Producto;

  @Property({ type: 'datetime' })
  precioDesde!: Date;

  /** Importe en centavos (convenciones, sección 7.1). */
  @Property({ type: MontoType })
  valor!: number;
}
