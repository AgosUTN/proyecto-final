import { Collection } from '@mikro-orm/core';
import { Embedded, Entity, Enum, Index, ManyToOne, OneToMany, OneToOne, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Direccion } from '../../shared/direccion';
import { TipoDocumentoDestinatario } from '../../shared/tipo-documento';
import { Usuario } from '../usuarios/usuario.entity';
import { Venta } from '../ventas/venta.entity';
import { Bulto } from './bulto.entity';

/** Estados de un pedido (RNS-ENV-02; decisiones de implementación, PEDIDO). */
export enum EstadoPedido {
  PENDIENTE_PREPARACION = 'PENDIENTE_PREPARACION',
  PREPARADO = 'PREPARADO',
  DESPACHADO = 'DESPACHADO',
  ENTREGADO = 'ENTREGADO',
  NO_ENTREGADO = 'NO_ENTREGADO',
  CANCELADO = 'CANCELADO',
}

/** Operador que transporta el pedido (decisiones de implementación, PEDIDO; reemplaza RNS-ENV-14). */
export enum OperadorLogistico {
  PROPIO = 'PROPIO',
  ANDREANI = 'ANDREANI',
}

/**
 * Envío de una venta (modelo de dominio, PEDIDO). Se crea cuando se completa una venta con envío y copia sus datos de
 * entrega, que no cambian aunque cambien los del cliente (RNS-ENV-04 a RNS-ENV-06). Es el todo de sus bultos. No se
 * elimina: se cancela con su venta. Se audita (RNS-AUD-02).
 */
@Entity()
@Auditada('PEDIDO')
@Index({ properties: ['estado'] })
export class Pedido extends BaseEntity {
  /** RNS-ENV-01: un pedido por venta. */
  @OneToOne(() => Venta, { owner: true, unique: true, deleteRule: 'restrict' })
  venta!: Venta;

  @Enum({ items: () => EstadoPedido })
  estado!: EstadoPedido;

  @Property({ length: 150 })
  nombreDestinatario!: string;

  @Embedded(() => Direccion)
  direccionDestino!: Direccion;

  @Property({ type: 'string', length: 30, nullable: true })
  telefonoContacto?: string | null;

  @Property({ type: 'string', length: 254, nullable: true })
  emailDestinatario?: string | null;

  @Enum({ items: () => TipoDocumentoDestinatario, nullable: true })
  tipoDocumento?: TipoDocumentoDestinatario | null;

  @Property({ type: 'string', length: 20, nullable: true })
  numeroDocumento?: string | null;

  /** Día de la venta más los días de entrega de la tarifa de la provincia de destino. Se modifica hasta el despacho. */
  @Property({ type: 'date' })
  fechaEntregaEstimada!: string;

  /** Texto opcional de hasta 500 caracteres. */
  @Property({ type: 'string', length: 500, nullable: true })
  observaciones?: string | null;

  /** Se asigna al despachar; vacío antes (decisiones de implementación, PEDIDO). */
  @Enum({ items: () => OperadorLogistico, nullable: true })
  operadorLogistico?: OperadorLogistico | null;

  @Property({ type: 'string', length: 100, nullable: true })
  codigoSeguimiento?: string | null;

  /** Lo que cobra el operador, en centavos (RNS-ENV-12). Informativo: no modifica los totales de la venta. */
  @Property({ type: MontoType, nullable: true })
  costoEnvioOperador?: number | null;

  @Property({ type: 'datetime', nullable: true })
  fechaFinPreparacion?: Date | null;

  @Property({ type: 'datetime', nullable: true })
  fechaDespacho?: Date | null;

  @Property({ type: 'datetime', nullable: true })
  fechaEntrega?: Date | null;

  /** «Empleado_Despacho»: quien confirmó la preparación (RNS-ENV-07). */
  @ManyToOne(() => Usuario, { nullable: true, deleteRule: 'restrict' })
  preparadoPor?: Usuario | null;

  /** RNS-ENV-08: al menos uno para pasar a PREPARADO. */
  @OneToMany(() => Bulto, (bulto) => bulto.pedido, { orphanRemoval: true })
  bultos = new Collection<Bulto>(this);
}
