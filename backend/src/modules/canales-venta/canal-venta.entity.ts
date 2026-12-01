import { DecimalType } from '@mikro-orm/core';
import { Entity, Enum, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';

/** Canales de venta del sistema (modelo de dominio, CANAL_VENTA.nombre). La lista es fija: no se crean ni se borran. */
export enum NombreCanalVenta {
  MOSTRADOR = 'MOSTRADOR',
  MERCADO_LIBRE = 'MERCADO_LIBRE',
  ECOMMERCE_PROPIO = 'ECOMMERCE_PROPIO',
  REDES_SOCIALES = 'REDES_SOCIALES',
  VENTA_MANUAL_MAYORISTA = 'VENTA_MANUAL_MAYORISTA',
}

/**
 * Catálogo de canales de venta (modelo de dominio, CANAL_VENTA). Hay una fila por canal, creada al arrancar; solo se
 * editan la comisión y los indicadores.
 */
@Entity()
export class CanalVenta extends BaseEntity {
  @Enum({ items: () => NombreCanalVenta, unique: true })
  nombre!: NombreCanalVenta;

  /** Comisión informativa del canal (RNS-CAN-03): no se descuenta de ninguna venta. */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  comisionPorcentaje!: number;

  /** Si el canal genera pedidos de forma automática. */
  @Property({ type: 'boolean' })
  esAutomatizado!: boolean;

  /** Si las ventas del canal requieren un envío. */
  @Property({ type: 'boolean' })
  requiereEnvio!: boolean;
}
