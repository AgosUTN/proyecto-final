import { Collection, DecimalType, type Opt } from '@mikro-orm/core';
import { Entity, Enum, ManyToMany, ManyToOne, OneToMany, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { Categoria } from '../categorias/categoria.entity';
import { Proveedor } from '../proveedores/proveedor.entity';
import { ProductoCosto } from './producto-costo.entity';
import { ProductoPrecio } from './producto-precio.entity';
import { ProductoVariante } from './producto-variante.entity';

/**
 * Tipo de producto (decisiones de implementación, PRODUCTO): un bien se vende y tiene stock; un servicio se contrata a
 * un proveedor y solo se usa en compras.
 */
export enum TipoProducto {
  BIEN = 'BIEN',
  SERVICIO = 'SERVICIO',
}

/**
 * Bien físico disponible para la venta, o servicio que se contrata a un proveedor (modelo de dominio, PRODUCTO). Es el todo de sus variantes, precios y costos:
 * se crean y se borran con él. Se audita (RNS-AUD-02).
 */
@Entity()
@Auditada('PRODUCTO')
export class Producto extends BaseEntity {
  /**
   * No se edita después del alta. El valor por defecto completa los productos anteriores a este atributo al sincronizar
   * el esquema.
   */
  @Enum({ items: () => TipoProducto, default: TipoProducto.BIEN })
  tipo: TipoProducto & Opt = TipoProducto.BIEN;

  @Property({ length: 150 })
  nombre!: string;

  /** Para el catálogo online. */
  @Property({ type: 'text' })
  descripcion!: string;

  /** Umbral para la alerta de reposición. */
  @Property({ type: 'integer' })
  stockMinimo!: number;

  /** Único (RNS-STK-10) y parte del SKU de sus variantes: no se edita después del alta. */
  @Property({ length: 20, unique: true })
  codigoInterno!: string;

  /** En kilogramos (RNS-STK-17). */
  @Property({ type: new DecimalType('number'), precision: 10, scale: 3, nullable: true })
  pesoUnitario?: number | null;

  /** Si el tamaño de sus variantes es una capacidad (RNS-STK-14). */
  @Property({ type: 'boolean', default: false })
  tamanioPorCapacidad: boolean & Opt = false;

  /** Se crea inactivo: se activa cuando su variante principal tiene foto (RNS-STK-03). */
  @Property({ type: 'boolean', default: false })
  activo: boolean & Opt = false;

  /** Usa las tolerancias de compra generales (`TOLERANCIA_COMPRA`) en lugar de las propias. */
  @Property({ type: 'boolean', default: true })
  usaToleranciaBase: boolean & Opt = true;

  /** Porcentaje de 0 a 100. Nulo cuando usa la tolerancia base. */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2, nullable: true })
  toleranciaPrecioPorcentaje?: number | null;

  /** Porcentaje de 0 a 100. Nulo cuando un bien usa la tolerancia base; en un servicio vale siempre 0. */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2, nullable: true })
  toleranciaCantidadPorcentaje?: number | null;

  /** Categoría hoja (RNS-CAT-05/06). */
  @ManyToOne(() => Categoria)
  categoria!: Categoria;

  /** Uno o más proveedores (RNS-OC-10). */
  @ManyToMany(() => Proveedor)
  proveedores = new Collection<Proveedor>(this);

  @OneToMany(() => ProductoVariante, (variante) => variante.producto, { orphanRemoval: true })
  variantes = new Collection<ProductoVariante>(this);

  @OneToMany(() => ProductoPrecio, (precio) => precio.producto, { orphanRemoval: true })
  precios = new Collection<ProductoPrecio>(this);

  @OneToMany(() => ProductoCosto, (costo) => costo.producto, { orphanRemoval: true })
  costos = new Collection<ProductoCosto>(this);
}
