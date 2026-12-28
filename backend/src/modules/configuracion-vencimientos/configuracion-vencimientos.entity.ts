import { Entity, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';

/** Días de anticipación con los que se avisa un vencimiento, si nadie los cambió. */
export const DIAS_ANTICIPACION_POR_DEFECTO = 7;

/**
 * Parámetro de los avisos de vencimiento de los compromisos de pago (modelo de dominio, CONFIGURACION_VENCIMIENTOS).
 * Registro único, creado al arrancar; solo se edita. No se audita: no cambia ninguna operación.
 */
@Entity()
export class ConfiguracionVencimientos extends BaseEntity {
  /** De 0 a 60. Con 0, solo está por vencer lo que vence en el día. */
  @Property({ type: 'integer' })
  diasAnticipacionVencimientos!: number;
}
