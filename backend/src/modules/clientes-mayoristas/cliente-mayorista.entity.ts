import type { Opt } from '@mikro-orm/core';
import { Embedded, Entity, Enum, OneToOne, Property } from '@mikro-orm/decorators/legacy';
import { CondicionIva } from '../../shared/condicion-iva';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Direccion } from '../../shared/direccion';
import { Usuario } from '../usuarios/usuario.entity';

/**
 * Cliente corporativo con datos fiscales y límite de crédito (modelo de dominio, CLIENTE_MAYORISTA). Se audita
 * (RNS-AUD-02). El atributo `estado` del modelo se reemplaza por `activo` (decisiones de implementación).
 */
@Entity()
@Auditada('CLIENTE_MAYORISTA')
export class ClienteMayorista extends BaseEntity {
  @Property({ length: 150 })
  razonSocial!: string;

  /** Once dígitos, sin guiones. Único entre todos los clientes mayoristas, activos o inactivos. */
  @Property({ length: 11, unique: true })
  cuit!: string;

  /**
   * Define la letra de la factura de sus ventas y se copia a cada una (decisiones de implementación). Obligatoria en el
   * formulario; solo falta en los clientes cargados antes de que existiera el atributo.
   */
  @Enum({ items: () => CondicionIva, nullable: true })
  condicionIva?: CondicionIva | null;

  /** En minúsculas. */
  @Property({ length: 254 })
  emailFacturacion!: string;

  /** Límite individual de deuda, en centavos. Cero indica que el cliente no opera a crédito. */
  @Property({ type: MontoType })
  limiteCredito!: number;

  /** Plazo de pago por defecto, en días. Cero indica pago de contado. */
  @Property({ type: 'integer' })
  plazoPagoDefault!: number;

  @Property({ length: 30 })
  telefono!: string;

  @Embedded(() => Direccion)
  direccionFiscal!: Direccion;

  @Embedded(() => Direccion)
  direccionEntrega!: Direccion;

  /**
   * Cuenta de acceso del cliente. Opcional mientras no esté definida la sesión de cliente (decisiones de
   * implementación); un usuario se asocia con un solo cliente mayorista.
   */
  @OneToOne(() => Usuario, { nullable: true, owner: true, unique: true })
  usuario: Usuario | null = null;

  /** Baja lógica: falso cuando se elimina un cliente con ventas. */
  @Property({ type: 'boolean', default: true })
  activo: boolean & Opt = true;
}
