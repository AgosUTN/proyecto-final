import { Entity, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';

/**
 * Tienda online vinculada (una sola fila). No figura en el modelo de dominio: es un dato técnico de la integración
 * (decisiones de implementación, `PUBLICACION_TIENDANUBE`; convenciones, sección 7.12).
 */
@Entity()
export class ConexionTiendanube extends BaseEntity {
  /** Identificador de la tienda en Tiendanube. */
  @Property({ length: 30 })
  tiendaId!: string;

  /** Token de acceso, cifrado con una clave derivada propia (convenciones, sección 6.1). No sale en ningún DTO. */
  @Property({ type: 'text' })
  credencial!: string;

  /** Permisos otorgados a la aplicación, separados por comas. */
  @Property({ length: 500 })
  permisos!: string;

  @Property({ length: 200 })
  nombreTienda!: string;

  @Property({ type: 'string', length: 300, nullable: true })
  urlTienda!: string | null;

  /** Ubicación de inventario donde se informa el stock, si la tienda trabaja con varias. */
  @Property({ type: 'string', length: 100, nullable: true })
  ubicacionId!: string | null;

  @Property({ type: 'datetime' })
  fechaVinculacion!: Date;
}
