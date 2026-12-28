import { DecimalType } from '@mikro-orm/core';
import { Entity, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';

/**
 * Tolerancias base para el control de remitos y facturas contra la orden de compra (modelo de dominio,
 * TOLERANCIA_COMPRA). Registro único, creado al arrancar; solo se edita. Se audita (decisiones de implementación,
 * TOLERANCIA_COMPRA).
 */
@Entity()
@Auditada('TOLERANCIA_COMPRA')
export class ToleranciaCompra extends BaseEntity {
  /** Porcentaje de 0 a 100: exceso admitido del precio de la factura sobre el de la orden. */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  toleranciaPrecioPorcentaje!: number;

  /** Porcentaje de 0 a 100: exceso admitido de la cantidad recibida o facturada sobre la pedida. */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  toleranciaCantidadPorcentaje!: number;

  /** Porcentaje de 0 a 100: exceso admitido del importe neto de la factura sobre la valuación a precios de la orden. */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  toleranciaTotalPorcentaje!: number;
}
