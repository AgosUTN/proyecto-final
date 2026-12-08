import { Entity, Property, Unique } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';

/**
 * Credencial vigente ante un servicio de ARCA (ticket de acceso). ARCA la otorga por doce horas y no entrega otra
 * mientras rige, de modo que se conserva entre reinicios del servidor. No figura en el modelo de dominio: es un dato
 * técnico de la integración (convenciones, sección 7.11).
 */
@Entity()
@Unique({ properties: ['entorno', 'servicio'] })
export class AccesoArca extends BaseEntity {
  /** Entorno de ARCA que la otorgó: `homologacion` o `produccion`. */
  @Property({ length: 20 })
  entorno!: string;

  /** Servicio para el que rige: `wsfe`. */
  @Property({ length: 20 })
  servicio!: string;

  /** Token y firma, cifrados con una clave derivada propia (convenciones, sección 6.1). */
  @Property({ type: 'text' })
  credencial!: string;

  @Property({ type: 'datetime' })
  vencimiento!: Date;
}
