import type { Opt } from '@mikro-orm/core';
import { Entity, Enum, Index, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { LineaRecepcion } from '../recepciones/linea-recepcion.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { LineaVenta } from '../ventas/linea-venta.entity';

/**
 * Tipos de movimiento de stock (RNS-MOV-06). El tipo define el signo de la cantidad. Cada canal de venta tiene el suyo
 * (RNS-VMO-01; decisiones de implementación, MOVIMIENTO_STOCK).
 */
export enum TipoMovimientoStock {
  ENTRADA_COMPRA = 'ENTRADA_COMPRA',
  VENTA_MOSTRADOR = 'VENTA_MOSTRADOR',
  VENTA_ML = 'VENTA_ML',
  VENTA_ECOMMERCE = 'VENTA_ECOMMERCE',
  VENTA_REDES_SOCIALES = 'VENTA_REDES_SOCIALES',
  VENTA_MAYORISTA = 'VENTA_MAYORISTA',
  DEVOLUCION = 'DEVOLUCION',
  AJUSTE_INVENTARIO = 'AJUSTE_INVENTARIO',
  PERDIDA = 'PERDIDA',
  REVERSION_VENTA = 'REVERSION_VENTA',
}

/**
 * Cambio en el stock de una variante (modelo de dominio, MOVIMIENTO_STOCK). Inmutable: no se modifica ni se elimina y,
 * como evento de negocio, no se audita (RNS-AUD-05). Solo lo crea `stockService.registrarMovimiento` o el ajuste manual.
 */
@Entity()
@Index({ properties: ['variante', 'fechaMovimiento'] })
export class MovimientoStock extends BaseEntity {
  @Enum({ items: () => TipoMovimientoStock })
  tipo!: TipoMovimientoStock;

  /** Positiva o negativa según el tipo (RNS-MOV-06). */
  @Property({ type: 'integer' })
  cantidad!: number;

  @Property({ type: 'datetime' })
  fechaMovimiento: Date & Opt = new Date();

  /** Obligatorio en el ajuste de inventario y en la pérdida (RNS-MOV-03). */
  @Property({ type: 'string', length: 255, nullable: true })
  motivo?: string | null;

  /** Los movimientos de una venta la derivan de su línea (RNS-MOV-08); los demás la tienen siempre. */
  @ManyToOne(() => ProductoVariante, { nullable: true })
  variante?: ProductoVariante | null;

  /** Quien lo registró; los movimientos automáticos no tienen usuario (RNS-MOV-04). */
  @ManyToOne(() => Usuario, { nullable: true })
  usuario?: Usuario | null;

  /** Línea de venta que lo originó: la venta o su reversión (RNS-VMO-01/04). */
  @ManyToOne(() => LineaVenta, { nullable: true })
  lineaVenta?: LineaVenta | null;

  /** Línea de recepción que lo originó: la entrada de sus unidades conformes o aceptadas. */
  @ManyToOne(() => LineaRecepcion, { nullable: true })
  lineaRecepcion?: LineaRecepcion | null;
}
