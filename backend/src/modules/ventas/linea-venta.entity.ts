import { Collection, DecimalType, type Opt } from '@mikro-orm/core';
import { Entity, Enum, ManyToOne, OneToMany, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { MovimientoStock } from '../stock/movimiento-stock.entity';
import { contextoEdicion } from './edicion.contexto';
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
 * congelados al registrarla (RNS-VENTA-10/11), salvo que se edite la venta. La relación con la devolución se incorpora con ese módulo.
 */
@Entity()
@Auditada('LINEA_VENTA', { cuando: contextoEdicion.enCurso })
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

  /**
   * Línea que una edición quitó de una venta cobrada (decisiones de implementación, LINEA_VENTA). Queda CANCELADA para
   * conservar sus movimientos de stock y no forma parte de la venta (`lineasDe`).
   */
  @Property({ type: 'boolean', default: false })
  quitada: boolean & Opt = false;

  /** El de la venta, los de sus ediciones y el de su reversión (RNS-VMO-04). */
  @OneToMany(() => MovimientoStock, (movimiento) => movimiento.lineaVenta)
  movimientos = new Collection<MovimientoStock>(this);
}
