import { Entity, Enum, ManyToOne, OneToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { MetodoPagoProveedor } from '../proveedores/proveedor.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { CompromisoPago } from './compromiso-pago.entity';

/**
 * Pago de un compromiso (modelo de dominio, PAGO_PROVEEDOR). Lo cancela por el total, con su interés por mora, con dinero,
 * con saldo a favor o con ambos. No se edita ni se anula.
 */
@Entity()
export class PagoProveedor extends BaseEntity {
  /** Parte pagada con dinero, en centavos. */
  @Property({ type: MontoType })
  montoPagado!: number;

  /** Parte cubierta con saldo a favor, en centavos. */
  @Property({ type: MontoType })
  montoSaldoAFavor!: number;

  /** Interés por mora hasta `fechaPago`, en centavos; 0 si se pagó en término. */
  @Property({ type: MontoType })
  montoInteresMora!: number;

  /** Día calendario de Argentina. */
  @Property({ type: 'date' })
  fechaPago!: string;

  /** Vacío, como el comprobante y la cuenta, si todo se cubre con saldo a favor. */
  @Enum({ items: () => MetodoPagoProveedor, nullable: true })
  metodoPago?: MetodoPagoProveedor | null;

  /** Número del cheque, referencia de la transferencia o recibo. */
  @Property({ type: 'string', length: 50, nullable: true })
  numeroComprobante?: string | null;

  /** Solo en las transferencias. */
  @Property({ type: 'string', length: 50, nullable: true })
  numeroCuentaBancaria?: string | null;

  @Property({ type: 'text', nullable: true })
  observaciones?: string | null;

  /** Un compromiso se paga una sola vez. */
  @OneToOne(() => CompromisoPago, { owner: true, deleteRule: 'restrict' })
  compromiso!: CompromisoPago;

  /** Quien registró el pago (rol «Registrador»). */
  @ManyToOne(() => Usuario, { deleteRule: 'restrict' })
  usuarioRegistro!: Usuario;
}
