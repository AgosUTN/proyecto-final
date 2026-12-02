import type { Opt } from '@mikro-orm/core';
import { Entity, Enum, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';

/** Condición tributaria del proveedor (modelo de dominio, PROVEEDOR.condicion_tributaria). */
export enum CondicionTributaria {
  IVA = 'IVA',
  MONOTRIBUTO = 'MONOTRIBUTO',
  EXENTO = 'EXENTO',
}

/** Abastecedor de mercadería (modelo de dominio, PROVEEDOR). Se audita (RNS-AUD-02). */
@Entity()
@Auditada('PROVEEDOR')
export class Proveedor extends BaseEntity {
  @Property({ length: 150 })
  razonSocial!: string;

  /** Once dígitos, sin guiones. Único entre todos los proveedores, activos o inactivos. */
  @Property({ length: 11, unique: true })
  cuit!: string;

  /** En minúsculas. */
  @Property({ length: 254 })
  email!: string;

  @Property({ length: 30 })
  telefono!: string;

  /** Plazo de entrega, en días. Cero indica entrega inmediata. */
  @Property({ type: 'integer' })
  plazoEntregaDias!: number;

  /** Medios de pago que acepta el proveedor, en texto libre (transferencia, cheque, efectivo). */
  @Property({ length: 255 })
  metodosPago!: string;

  @Enum({ items: () => CondicionTributaria })
  condicionTributaria!: CondicionTributaria;

  /** Monto mínimo de compra, en centavos. Cero indica que no hay mínimo (RNS-OC-09). */
  @Property({ type: MontoType })
  montoMinimoCompra!: number;

  /**
   * Baja lógica: falso cuando se elimina un proveedor utilizado. Un proveedor inactivo no recibe nuevas órdenes de
   * compra (RNS-OC-09).
   */
  @Property({ type: 'boolean', default: true })
  activo: boolean & Opt = true;
}
