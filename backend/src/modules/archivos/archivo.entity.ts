import { BlobType } from '@mikro-orm/core';
import { Entity, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';

/**
 * Archivo guardado en la base de datos por el almacenamiento `base-de-datos` (convenciones, sección 7.6). No es una
 * entidad del modelo de dominio: es el soporte técnico de los archivos que las entidades referencian por su clave.
 */
@Entity()
export class Archivo extends BaseEntity {
  /** Tipo MIME: `image/jpeg`, `image/png`… */
  @Property({ length: 100 })
  tipo!: string;

  /** Tamaño en bytes. */
  @Property({ type: 'integer' })
  tamanio!: number;

  /** Hasta 16 MB (`MEDIUMBLOB`). No se carga salvo que se pida, para no traer los bytes en cada consulta. */
  @Property({ type: BlobType, columnType: 'mediumblob', lazy: true })
  contenido!: Buffer;
}
