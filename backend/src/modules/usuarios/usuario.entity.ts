import type { Opt } from '@mikro-orm/core';
import { Entity, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { Rol } from '../roles/rol.entity';

/**
 * Credencial de acceso (modelo de dominio, USUARIO). Se audita (RNS-AUD-02): la contraseña y la clave del autenticador,
 * sin sus valores; el último acceso, el último código aceptado y el cierre de sesiones, que el sistema actualiza solo,
 * no se auditan (convenciones, sección 7.4).
 */
@Entity()
@Auditada('USUARIO', {
  sinValores: ['hashContrasena', 'secretoAutenticador'],
  ignorar: ['ultimoAcceso', 'autenticadorUltimoPaso', 'sesionesValidasDesde'],
})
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

  /**
   * Clave de la aplicación de autenticador, cifrada (decisiones de implementación, USUARIO). Perezosa y oculta, como el
   * hash de la contraseña. Con `autenticadorActivoDesde` nulo es una activación sin confirmar.
   */
  @Property({ type: 'string', length: 255, nullable: true, lazy: true, hidden: true })
  secretoAutenticador?: string | null;

  /** Desde cuándo rige la verificación en dos pasos; nulo si no está activa. */
  @Property({ type: 'datetime', nullable: true })
  autenticadorActivoDesde?: Date | null;

  /** Último intervalo de 30 segundos cuyo código se aceptó: un código no se acepta dos veces. */
  @Property({ type: 'integer', nullable: true })
  autenticadorUltimoPaso?: number | null;

  /** Las sesiones emitidas antes de esta fecha no son válidas. La fija el cambio o el restablecimiento de la contraseña. */
  @Property({ type: 'datetime', nullable: true })
  sesionesValidasDesde?: Date | null;
}
