import { Entity, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';

/**
 * Política de devolución del comercio (modelo de dominio, POLITICA_DEVOLUCION). Es un registro único, creado al
 * arrancar; solo se edita.
 */
@Entity()
export class PoliticaDevolucion extends BaseEntity {
  /** Días desde la compra en los que se acepta una devolución sin motivo. */
  @Property({ type: 'integer' })
  diasHastaSinMotivo!: number;
}
