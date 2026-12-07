import { Collection, DecimalType } from '@mikro-orm/core';
import { Entity, Enum, ManyToOne, OneToMany, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { MovimientoStock } from '../stock/movimiento-stock.entity';
import { Venta } from './venta.entity';

/** Estados de una línea de venta (decisiones de implementación, LINEA_VENTA). */
export enum EstadoLineaVenta {
  VIGENTE = 'VIGENTE',
  DEVOLUCION_PARCIAL = 'DEVOLUCION_PARCIAL',
  DEVOLUCION_TOTAL = 'DEVOLUCION_TOTAL',
  CANCELADA = 'CANCELADA',
}

/**
 * Ítem de una venta (modelo de dominio, LINEA_VENTA). Entidad débil de la venta. Su precio y su subtotal quedan
 * congelados al registrarla (RNS-VENTA-10/11). La relación con la devolución se incorpora con ese módulo.
 */
@Entity()
export class LineaVenta extends BaseEntity {
  @ManyToOne(() => Venta)
  venta!: Venta;

  @ManyToOne(() => ProductoVariante)
  variante!: ProductoVariante;

  @Property({ type: 'integer' })
  cantidad!: number;

  /** Precio cobrado por unidad, en centavos; puede diferir del precio vigente (RNS-VENTA-10). */
  @Property({ type: MontoType })
  precioUnitarioVendido!: number;

  /** Porcentaje de 0 a 100 (decisiones de implementación, LINEA_VENTA). */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  descuentoAplicado!: number;

  /** Precio por cantidad menos el descuento, en centavos (RNS-VENTA-11). */
  @Property({ type: MontoType })
  subtotal!: number;

  /** Porcentaje de IVA aplicado, congelado al registrar la venta (decisiones de implementación, LINEA_VENTA). */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  alicuotaIva!: number;

  @Enum({ items: () => EstadoLineaVenta })
  estado!: EstadoLineaVenta;

  /** A lo sumo dos: el de la venta y el de su reversión (RNS-VMO-04). */
  @OneToMany(() => MovimientoStock, (movimiento) => movimiento.lineaVenta)
  movimientos = new Collection<MovimientoStock>(this);
}
