import { Entity, Property } from "@mikro-orm/decorators/legacy";
import { BaseEntity } from "../../shared/db/base.entity";

/**
 * Aplicación del negocio en el portal de socios de Tiendanube (una sola fila), configurada en Integraciones. No figura en
 * el modelo de dominio: es un dato técnico de la integración (convenciones, sección 7.12).
 */
@Entity()
export class AplicacionTiendanube extends BaseEntity {
  /** Identificador de la aplicación (`app_id`). */
  @Property({ length: 20 })
  appId!: string;

  /** Clave secreta (`client_secret`), cifrada con una clave derivada propia. No sale en ningún DTO. */
  @Property({ type: "text" })
  secreto!: string;

  /** Nombre con el que la aplicación se identifica ante la API de Tiendanube. */
  @Property({ length: 100 })
  nombre!: string;

  /** Correo electrónico de contacto que exige la API de Tiendanube junto con el nombre. */
  @Property({ length: 254 })
  correoContacto!: string;
}
