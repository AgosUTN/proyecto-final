import { DecimalType } from '@mikro-orm/core';
import { Entity, Enum, Index, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { Categoria } from '../categorias/categoria.entity';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { Producto } from '../productos/producto.entity';

/**
 * Forma del descuento (decisiones de implementación, DESCUENTO). `POR_VOLUMEN` no se usa: el volumen se expresa con
 * `cantidadMinimaCompra`.
 */
export enum TipoDescuento {
  PORCENTAJE = 'PORCENTAJE',
  FIJO_MONTO = 'FIJO_MONTO',
}

/** Alcance del descuento: toda la tienda o un registro del catálogo (modelo de dominio, DESCUENTO). */
export enum AplicableA {
  TODA_TIENDA = 'TODA_TIENDA',
  CATEGORIA = 'CATEGORIA',
  PRODUCTO = 'PRODUCTO',
  PRODUCTO_VARIANTE = 'PRODUCTO_VARIANTE',
}

/**
 * Promoción sobre el precio de venta (modelo de dominio, DESCUENTO). Rige en la venta en mostrador y por redes sociales
 * para las líneas de su alcance con al menos `cantidadMinimaCompra` unidades. No se elimina: se cancela. Se audita
 * (RNS-AUD-02).
 */
@Entity()
@Auditada('DESCUENTO')
@Index({ properties: ['fechaInicio', 'fechaFin'] })
export class Descuento extends BaseEntity {
  /** De 1 a 100 caracteres; puede repetirse (una promoción que vuelve cada año). */
  @Property({ length: 100 })
  nombre!: string;

  @Enum({ items: () => TipoDescuento })
  tipoDescuento!: TipoDescuento;

  /**
   * Porcentaje del precio, de 0,01 a 100, o importe que se descuenta de cada unidad, en pesos, según `tipoDescuento`.
   * Por tener los dos sentidos no se guarda en centavos: el servicio convierte el importe al usarlo.
   */
  @Property({ type: new DecimalType('number'), precision: 12, scale: 2 })
  valor!: number;

  @Enum({ items: () => AplicableA })
  aplicableA!: AplicableA;

  /** Primer día en que rige, sin hora (día calendario de Argentina). */
  @Property({ type: 'date' })
  fechaInicio!: string;

  /** Último día en que rige, inclusive. */
  @Property({ type: 'date' })
  fechaFin!: string;

  /** Día en que se canceló; nula mientras no se cancele. Desde la cancelación, el descuento no rige. */
  @Property({ type: 'date', nullable: true })
  fechaCancelacion?: string | null;

  /** Unidades de la línea a partir de las cuales rige, desde 1. Permite armar escalas por cantidad. */
  @Property({ type: 'integer' })
  cantidadMinimaCompra!: number;

  /** Solo cuando `aplicableA` es CATEGORIA: rige también para sus subcategorías. */
  @ManyToOne(() => Categoria, { nullable: true, deleteRule: 'restrict' })
  categoria?: Categoria | null;

  /** Solo cuando `aplicableA` es PRODUCTO: rige para todas sus variantes. */
  @ManyToOne(() => Producto, { nullable: true, deleteRule: 'restrict' })
  producto?: Producto | null;

  /** Solo cuando `aplicableA` es PRODUCTO_VARIANTE. */
  @ManyToOne(() => ProductoVariante, { nullable: true, deleteRule: 'restrict' })
  variante?: ProductoVariante | null;
}
