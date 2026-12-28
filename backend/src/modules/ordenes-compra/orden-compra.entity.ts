import { Collection, DecimalType } from '@mikro-orm/core';
import { Entity, Enum, Index, ManyToOne, OneToMany, Property } from '@mikro-orm/decorators/legacy';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { CondicionPago } from '../condiciones-pago/condicion-pago.entity';
import { Proveedor } from '../proveedores/proveedor.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { LineaOrdenCompra } from './linea-orden-compra.entity';

/** Estados de una orden de compra (decisiones de implementación, ORDEN_COMPRA). No tiene borrador: nace ENVIADA. */
export enum EstadoOrdenCompra {
  ENVIADA = 'ENVIADA',
  PARCIALMENTE_RECIBIDA = 'PARCIALMENTE_RECIBIDA',
  COMPLETADA = 'COMPLETADA',
  COMPLETADA_CON_FALTANTE = 'COMPLETADA_CON_FALTANTE',
  CANCELADA = 'CANCELADA',
}

/**
 * Solicitud formal de compra a un proveedor (modelo de dominio, ORDEN_COMPRA). Es el todo de sus líneas. Una orden
 * guardada no se edita ni se elimina: solo cambia de estado. Graba la condición de pago y la tasa de mora vigentes al
 * guardarla, que no cambian aunque después se editen la condición o el proveedor. Se audita (RNS-AUD-02).
 */
@Entity()
@Auditada('ORDEN_COMPRA')
@Index({ properties: ['fechaEmision'] })
@Index({ properties: ['estado'] })
export class OrdenCompra extends BaseEntity {
  /** `OC-AAAA-NNNN`: el año de emisión y un correlativo que vuelve a 0001 cada año. Único. */
  @Property({ length: 20, unique: true })
  numeroOrden!: string;

  /** Día de emisión en Argentina, sin hora (`2026-12-12`). */
  @Property({ type: 'date' })
  fechaEmision!: string;

  /** Día de emisión más el plazo de entrega del proveedor. Es la única fecha de entrega de la orden. */
  @Property({ type: 'date' })
  fechaEntregaEstimada!: string;

  @Enum({ items: () => EstadoOrdenCompra })
  estado!: EstadoOrdenCompra;

  /** Suma de los subtotales de las líneas, en centavos. */
  @Property({ type: MontoType })
  montoTotal!: number;

  @Property({ type: 'text', nullable: true })
  observaciones?: string | null;

  /** Copia de la condición de pago al guardar. */
  @Property({ type: 'integer' })
  cantidadCuotas!: number;

  /** Copia de la condición de pago al guardar. */
  @Property({ type: 'integer' })
  diasPrimeraCuota!: number;

  /** Copia de la condición de pago al guardar. */
  @Property({ type: 'integer' })
  diasEntreCuotas!: number;

  /** Copia del proveedor al guardar: porcentaje de 0 a 100 con hasta dos decimales (RNS-CPG-05). */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2 })
  tasaInteresMoraAnual!: number;

  /** Motivo del cierre con faltante (RNS-OC-07), de hasta 500 caracteres. */
  @Property({ type: 'text', nullable: true })
  motivoCierre?: string | null;

  /** Fecha y hora del cierre con faltante. */
  @Property({ type: 'datetime', nullable: true })
  fechaCierre?: Date | null;

  @ManyToOne(() => Proveedor, { deleteRule: 'restrict' })
  proveedor!: Proveedor;

  /** Condición elegida al guardar; sus valores quedan copiados en la orden. */
  @ManyToOne(() => CondicionPago, { deleteRule: 'restrict' })
  condicionPago!: CondicionPago;

  /**
   * Quien emitió la orden: el usuario de la sesión al guardarla. Es obligatorio, y la entidad lo exige al crearla. La
   * columna admite nulos solo porque `schema.update` no puede agregarla como obligatoria a una tabla con órdenes
   * anteriores a ella; esas órdenes no informan quién las emitió.
   */
  @ManyToOne(() => Usuario, { nullable: true, deleteRule: 'restrict' })
  usuarioEmision!: Usuario;

  /** De 1 a 100, todas del mismo tipo de producto. */
  @OneToMany(() => LineaOrdenCompra, (linea) => linea.orden, { orphanRemoval: true, orderBy: { id: 'asc' } })
  lineas = new Collection<LineaOrdenCompra>(this);
}
