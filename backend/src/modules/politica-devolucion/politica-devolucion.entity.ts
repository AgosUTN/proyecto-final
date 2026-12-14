import type { Opt } from '@mikro-orm/core';
import { Entity, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';

/**
 * Política de devolución del comercio (modelo de dominio, POLITICA_DEVOLUCION). Es un registro único, creado al
 * arrancar; solo se edita.
 */
@Entity()
export class PoliticaDevolucion extends BaseEntity {
  /** Días desde la compra en los que se acepta una devolución sin motivo, en las ventas en el local. */
  @Property({ type: 'integer' })
  diasHastaSinMotivo!: number;

  /** Días desde la entrega en los que el comprador puede arrepentirse de una venta a distancia (Ley 24.240, art. 34). */
  @Property({ type: 'integer', default: 10 })
  diasHastaSinMotivoDistancia!: number & Opt;
}
