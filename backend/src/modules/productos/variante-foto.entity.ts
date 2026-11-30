import { Entity, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { ProductoVariante } from './producto-variante.entity';

/** Foto de una variante (modelo de dominio, VARIANTE_FOTO; RNS-STK-03 a 06). */
@Entity()
export class VarianteFoto extends BaseEntity {
  @ManyToOne(() => ProductoVariante, { deleteRule: 'cascade' })
  variante!: ProductoVariante;

  /** Dirección desde la que se muestra: la pública del almacenamiento o la de la API (`/api/productos/fotos/:id/archivo`). */
  @Property({ length: 500 })
  url!: string;

  /** Orden de visualización, desde 1; la de orden 1 se muestra primero (RNS-STK-04/06). */
  @Property({ type: 'integer' })
  orden!: number;

  /** Clave del archivo en el almacenamiento configurado. Dato técnico: no sale en ningún DTO. */
  @Property({ length: 200 })
  clave!: string;
}
