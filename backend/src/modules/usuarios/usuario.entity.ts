import type { Opt } from '@mikro-orm/core';
import { Entity, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { Rol } from '../roles/rol.entity';

/**
 * Credencial de acceso (modelo de dominio, USUARIO). Se audita (RNS-AUD-02): la contraseña, sin sus valores; el último
 * acceso, que actualiza el inicio de sesión, no se audita (convenciones, sección 7.4).
 */
@Entity()
@Auditada('USUARIO', { sinValores: ['hashContrasena'], ignorar: ['ultimoAcceso'] })
export class Usuario extends BaseEntity {
  /** Login único (RNS-USU-03). */
  @Property({ length: 50, unique: true })
  nombreUsuario!: string;

  /** Único (RNS-USU-03). Se guarda en minúsculas. */
  @Property({ length: 254, unique: true })
  email!: string;

  /** Hash de bcrypt. Es perezoso y oculto: solo se carga para verificar el inicio de sesión y nunca se serializa. */
  @Property({ type: 'string', length: 60, nullable: true, lazy: true, hidden: true })
  hashContrasena?: string | null;

  @Property({ type: 'boolean', default: true })
  activo: boolean & Opt = true;

  /** Nulo hasta el primer inicio de sesión. */
  @Property({ type: 'datetime', nullable: true })
  ultimoAcceso?: Date | null;

  @ManyToOne(() => Rol)
  rol!: Rol;
}
