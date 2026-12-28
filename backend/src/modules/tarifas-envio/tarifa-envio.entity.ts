import { Entity, Enum, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Provincia } from '../../shared/direccion';

/**
 * Tarifa fija de envío por provincia de destino (modelo de dominio, TARIFA_ENVIO), hasta la cotización del operador
 * logístico. Lista fija: una fila por provincia, creada al arrancar; solo se editan el importe y los días de entrega.
 * No se audita: RNS-AUD-02 no la incluye.
 */
@Entity()
export class TarifaEnvio extends BaseEntity {
  @Enum({ items: () => Provincia, unique: true })
  provincia!: Provincia;

  /** Importe que se cobra al comprador, en centavos. Sin valor, el envío se informa a mano. */
  @Property({ type: MontoType, nullable: true })
  importe?: number | null;

  /** Días corridos desde la venta hasta la entrega estimada del pedido. */
  @Property({ type: 'integer' })
  diasEntrega!: number;
}
