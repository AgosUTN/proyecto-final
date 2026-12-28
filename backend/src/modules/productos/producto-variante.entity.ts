import { Collection, DecimalType, type Opt } from '@mikro-orm/core';
import { Entity, ManyToOne, OneToMany, OneToOne, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { StockDisponible } from '../stock/stock-disponible.entity';
import { Producto } from './producto.entity';
import { VarianteFoto } from './variante-foto.entity';

/**
 * Versión de un producto según su color, material y tamaño (modelo de dominio, PRODUCTO_VARIANTE). Entidad débil del
 * producto. Se audita (RNS-AUD-02).
 */
@Entity()
@Auditada('PRODUCTO_VARIANTE')
export class ProductoVariante extends BaseEntity {
  @ManyToOne(() => Producto)
  producto!: Producto;

  /** Generado a partir del código interno y de los atributos; único (RNS-STK-11 a 14). */
  @Property({ length: 60, unique: true })
  codigoSku!: string;

  @Property({ type: 'string', length: 50, nullable: true })
  color?: string | null;

  @Property({ type: 'string', length: 50, nullable: true })
  material?: string | null;

  @Property({ type: 'string', length: 50, nullable: true })
  tamanio?: string | null;

  /** Exactamente una por producto: la primera creada (RNS-STK-02). */
  @Property({ type: 'boolean' })
  esPrincipal!: boolean;

  @Property({ type: new DecimalType('number'), precision: 8, scale: 2, nullable: true })
  altoCm?: number | null;

  @Property({ type: new DecimalType('number'), precision: 8, scale: 2, nullable: true })
  anchoCm?: number | null;

  @Property({ type: new DecimalType('number'), precision: 8, scale: 2, nullable: true })
  largoCm?: number | null;

  /** Se crea inactiva; se activa y se desactiva junto con su producto (decisión del equipo). */
  @Property({ type: 'boolean', default: false })
  activo: boolean & Opt = false;

  /** Stock de la variante (RNS-MOV-09); lo crea y lo elimina el módulo de stock. */
  @OneToOne(() => StockDisponible, (stock) => stock.variante, { nullable: true })
  stock?: StockDisponible | null;

  /** Fotos en orden de visualización (RNS-STK-04/06). */
  @OneToMany(() => VarianteFoto, (foto) => foto.variante, { orphanRemoval: true, orderBy: { orden: 'asc' } })
  fotos = new Collection<VarianteFoto>(this);
}
