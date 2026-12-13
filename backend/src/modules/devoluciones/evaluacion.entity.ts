import type { Opt } from '@mikro-orm/core';
import { Entity, ManyToOne, OneToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { Devolucion } from './devolucion.entity';

/**
 * Evaluación de una devolución (modelo de dominio, EVALUACION; CUU10.4). Una por devolución (RNS-EVAL-01). Como evento
 * de negocio, no se audita (RNS-AUD-05) y no se modifica ni se elimina.
 */
@Entity()
export class Evaluacion extends BaseEntity {
  @OneToOne(() => Devolucion, (devolucion) => devolucion.evaluacion, { owner: true, unique: true })
  devolucion!: Devolucion;

  /** RNS-EVAL-04: quien evalúa. */
  @ManyToOne(() => Usuario)
  usuario!: Usuario;

  @Property({ type: 'datetime' })
  fechaEvaluacion: Date & Opt = new Date();

  @Property({ type: 'boolean' })
  devolucionAprobada!: boolean;

  @Property({ type: 'boolean' })
  reembolsaEnvio!: boolean;

  /** RNS-EVAL-03: obligatorias al rechazar. */
  @Property({ type: 'string', length: 500, nullable: true })
  observaciones?: string | null;
}
