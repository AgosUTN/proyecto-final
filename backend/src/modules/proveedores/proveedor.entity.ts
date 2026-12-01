import { DecimalType, type Opt } from '@mikro-orm/core';
import { Entity, Enum, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';

/** Condición tributaria del proveedor (modelo de dominio, PROVEEDOR). */
export enum CondicionTributaria {
  IVA = 'IVA',
  MONOTRIBUTO = 'MONOTRIBUTO',
  EXENTO = 'EXENTO',
}

/** Métodos con los que se le paga al proveedor: los de `PAGO_PROVEEDOR.metodo_pago` (modelo de dominio, PROVEEDOR). */
export enum MetodoPagoProveedor {
  TRANSFERENCIA = 'TRANSFERENCIA',
  CHEQUE = 'CHEQUE',
  EFECTIVO = 'EFECTIVO',
}

/**
 * Abastecedor de mercadería (modelo de dominio, PROVEEDOR). Las órdenes de compra, los compromisos de pago y la cuenta
 * corriente se incorporan con el bloque de compras; la relación con los productos (RNS-OC-10), con Productos. Se audita
 * (RNS-AUD-02).
 */
@Entity()
@Auditada('PROVEEDOR')
export class Proveedor extends BaseEntity {
  @Property({ length: 150 })
  razonSocial!: string;

  /** 11 dígitos sin guiones, con dígito verificador válido. Único, aunque el proveedor esté inactivo. */
  @Property({ length: 11, unique: true })
  cuit!: string;

  /** Se guarda en minúsculas. */
  @Property({ length: 254 })
  email!: string;

  @Property({ length: 30 })
  telefono!: string;

  @Property({ type: 'integer' })
  plazoEntregaDias!: number;

  /** Al menos un método, sin repetidos, en el orden de `MetodoPagoProveedor`. */
  @Property({ type: 'json' })
  metodosPago!: MetodoPagoProveedor[];

  @Enum({ items: () => CondicionTributaria })
  condicionTributaria!: CondicionTributaria;

  /** `DECIMAL(12,2)`; el servicio lo calcula en centavos (convenciones, sección 7.1). */
  @Property({ type: new DecimalType('number'), precision: 12, scale: 2 })
  montoMinimoCompra!: number;

  /** Baja lógica: falso cuando se elimina un proveedor asignado a productos o con órdenes de compra. */
  @Property({ type: 'boolean', default: true })
  activo: boolean & Opt = true;
}
