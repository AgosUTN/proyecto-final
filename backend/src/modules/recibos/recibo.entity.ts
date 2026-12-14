import { Entity, Enum, Index, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { ClienteMayorista } from '../clientes-mayoristas/cliente-mayorista.entity';
import { NombreMedioPago } from '../medios-pago/medio-pago.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { Venta } from '../ventas/venta.entity';

/**
 * Recibo del cobro de una cuota de una venta mayorista (decisiones de implementación, RECIBO). Su número es el
 * identificador. Conserva los datos del momento del cobro: no se edita ni se elimina, se anula.
 */
@Entity()
@Index({ properties: ['clienteMayorista', 'fecha'] })
export class Recibo extends BaseEntity {
  @Property({ type: 'datetime' })
  fecha!: Date;

  @ManyToOne(() => ClienteMayorista)
  clienteMayorista!: ClienteMayorista;

  @ManyToOne(() => Venta)
  venta!: Venta;

  @Property({ type: 'integer' })
  numeroCuota!: number;

  /** Cuotas que tenía la venta: «cuota 2 de 3». */
  @Property({ type: 'integer' })
  cantidadCuotas!: number;

  /** Fecha sin hora, como `2026-12-31`. */
  @Property({ type: 'date' })
  fechaVencimiento!: string;

  /** Saldo de la cuota antes del cobro, en centavos. */
  @Property({ type: MontoType })
  saldoAnterior!: number;

  /** En centavos. */
  @Property({ type: MontoType })
  importe!: number;

  @Enum({ items: () => NombreMedioPago })
  medioPago!: NombreMedioPago;

  /** Número de la transferencia u otro dato del pago. */
  @Property({ type: 'string', length: 100, nullable: true })
  referencia?: string | null;

  /** Quien registró el cobro. */
  @ManyToOne(() => Usuario)
  usuario!: Usuario;

  @Property({ type: 'datetime', nullable: true })
  fechaAnulacion?: Date | null;

  @ManyToOne(() => Usuario, { nullable: true })
  usuarioAnulacion?: Usuario | null;
}

/** Número con el que se muestra un recibo: `R-00031`. */
export function numeroDeRecibo(id: number): string {
  return `R-${String(id).padStart(5, '0')}`;
}
