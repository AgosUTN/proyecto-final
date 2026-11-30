import type { Opt } from '@mikro-orm/core';
import { Entity, Formula, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';

/**
 * Rol definido por el administrador: nombre y permisos elegidos del catálogo del sistema (modelo de dominio, ROL).
 * La autorización verifica los permisos, nunca el nombre del rol. Se audita (modelo de dominio, RNS-AUD-02) cuando
 * exista el mecanismo de auditoría (convenciones, sección 7.4).
 */
@Entity()
export class Rol extends BaseEntity {
  /** Único entre los roles, sin distinguir mayúsculas ni tildes (intercalación de MySQL). */
  @Property({ length: 80, unique: true })
  nombre!: string;

  @Property({ length: 255 })
  descripcion!: string;

  /** Códigos del catálogo de `shared/auth/permisos.ts`. */
  @Property({ type: 'json' })
  permisos!: string[];

  /** Baja lógica: falso cuando se elimina un rol cuyos usuarios están todos inactivos. Inactivo, no otorga permisos. */
  @Property({ type: 'boolean', default: true })
  activo: boolean & Opt = true;

  /**
   * Cantidad de usuarios activos con este rol. Se calcula en la misma consulta y no se almacena. En un rol recién
   * creado o modificado queda desactualizada hasta volver a leerlo (`em().refresh`).
   */
  @Formula((columnas) => `(select count(*) from \`usuario\` u where u.\`rol_id\` = ${columnas.id} and u.\`activo\` = 1)`, {
    type: 'integer',
  })
  usuariosActivos?: number & Opt;
}
