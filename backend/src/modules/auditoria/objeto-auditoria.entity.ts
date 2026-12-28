import { Entity, Enum, Index, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { Usuario } from '../usuarios/usuario.entity';

/** Acción registrada en un objeto de auditoría (modelo de dominio, OBJETO_AUDITORIA). */
export enum AccionAuditoria {
  ALTA = 'ALTA',
  MODIFICACION = 'MODIFICACION',
  BAJA_LOGICA = 'BAJA_LOGICA',
  BAJA_FISICA = 'BAJA_FISICA',
}

/**
 * Registro de un cambio sobre un campo de una entidad auditada (modelo de dominio, OBJETO_AUDITORIA). Lo escribe solo
 * el subscriber de auditoría y es inmutable (RNS-AUD-03): ningún endpoint lo edita ni lo elimina.
 */
@Entity()
@Index({ properties: ['entidad', 'idEntidad'] })
export class ObjetoAuditoria extends BaseEntity {
  @Index()
  @Property({ type: 'datetime' })
  fechaHora!: Date;

  /** Formato `ACCION_CAMPO_FROM_VALOR_ANTERIOR_TO_VALOR_NUEVO` (RNS-AUD-04). */
  @Property({ type: 'text' })
  motivoSistema!: string;

  /** Nombre de la entidad auditada (RNS-AUD-01): `CATEGORIA`, `ROL`, `USUARIO`… */
  @Property({ length: 50 })
  entidad!: string;

  /** Identificador del registro auditado. No es una clave foránea: se conserva aunque el registro se elimine. */
  @Property({ type: 'integer' })
  idEntidad!: number;

  @Enum({ items: () => AccionAuditoria })
  accion!: AccionAuditoria;

  /** Usuario de la sesión que hizo el cambio. */
  @ManyToOne(() => Usuario, { deleteRule: 'restrict' })
  usuario!: Usuario;
}
