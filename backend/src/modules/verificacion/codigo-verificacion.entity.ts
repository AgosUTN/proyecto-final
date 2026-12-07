import type { Opt } from '@mikro-orm/core';
import { Entity, Enum, ManyToOne, Property, Unique } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { Usuario } from '../usuarios/usuario.entity';

/** Operación que un código de verificación confirma (decisiones de implementación, CODIGO_VERIFICACION). */
export enum PropositoCodigo {
  CAMBIO_CONTRASENA = 'CAMBIO_CONTRASENA',
  INICIO_SESION = 'INICIO_SESION',
  DESACTIVAR_AUTENTICADOR = 'DESACTIVAR_AUTENTICADOR',
}

/**
 * Código de un solo uso enviado al correo electrónico de un usuario (decisiones de implementación,
 * CODIGO_VERIFICACION). Hay, como máximo, uno por usuario y propósito: emitir otro reemplaza al anterior. No se audita.
 */
@Entity()
@Unique({ properties: ['usuario', 'proposito'] })
export class CodigoVerificacion extends BaseEntity {
  @ManyToOne(() => Usuario, { deleteRule: 'cascade' })
  usuario!: Usuario;

  @Enum({ items: () => PropositoCodigo })
  proposito!: PropositoCodigo;

  /** HMAC-SHA256 del código, en hexadecimal. El código no se guarda. */
  @Property({ length: 64 })
  hashCodigo!: string;

  /** Momento del último envío: entre dos envíos pasa, al menos, un minuto. */
  @Property({ type: 'datetime' })
  emitido!: Date;

  @Property({ type: 'datetime' })
  vence!: Date;

  /** Intentos fallidos. Al llegar al máximo, el código deja de servir. */
  @Property({ type: 'integer', default: 0 })
  intentos: number & Opt = 0;

  @Property({ type: 'boolean', default: false })
  usado: boolean & Opt = false;
}
