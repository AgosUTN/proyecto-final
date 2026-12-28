import { Collection } from '@mikro-orm/core';
import { Entity, Index, ManyToMany, ManyToOne, OneToMany, Property, Unique } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { ComprobanteProveedor } from '../comprobantes-proveedor/comprobante-proveedor.entity';
import { OrdenCompra } from '../ordenes-compra/orden-compra.entity';
import { Proveedor } from '../proveedores/proveedor.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { LineaRecepcion } from './linea-recepcion.entity';

/**
 * Registro de la llegada de mercadería con el remito del proveedor (modelo de dominio, RECEPCIÓN_MERCADERÍA). No tiene
 * estados: se registra en una sola operación y no se edita ni se anula (decisiones de implementación,
 * RECEPCIÓN_MERCADERÍA). Como documento de compra, no se audita (RNS-AUD-02).
 */
@Entity()
@Unique({ properties: ['proveedor', 'numeroRemitoProveedor'] })
@Index({ properties: ['fechaRecepcion'] })
export class RecepcionMercaderia extends BaseEntity {
  /** Número del remito del proveedor, único por proveedor. */
  @Property({ length: 50 })
  numeroRemitoProveedor!: string;

  /** Día de la recepción en Argentina, sin hora (`2026-12-12`). No puede ser futuro. */
  @Property({ type: 'date' })
  fechaRecepcion!: string;

  @Property({ type: 'text', nullable: true })
  observacionesGenerales?: string | null;

  /** Clave del archivo del remito en el almacenamiento (convenciones, sección 7.6). Se adjunta una sola vez. */
  @Property({ length: 255, nullable: true })
  remitoPdf?: string | null;

  /** Aprobación de una tolerancia de cantidad superada; nulos si ninguna línea la supera. */
  @Property({ type: 'datetime', nullable: true })
  fechaAprobacion?: Date | null;

  @Property({ type: 'text', nullable: true })
  motivoAprobacion?: string | null;

  @ManyToOne(() => Proveedor, { deleteRule: 'restrict' })
  proveedor!: Proveedor;

  /** Órdenes cuyas líneas consume; ninguna en una recepción registrada contra facturas o sin orden. */
  @ManyToMany(() => OrdenCompra, undefined, { owner: true, orderBy: { id: 'asc' } })
  ordenes = new Collection<OrdenCompra>(this);

  /** Facturas asociadas: las que el remito invocó, porque llegaron antes, o las que lo facturaron después. */
  @ManyToMany(() => ComprobanteProveedor, (comprobante) => comprobante.recepciones, { orderBy: { id: 'asc' } })
  facturas = new Collection<ComprobanteProveedor>(this);

  /** Quien recibe: el usuario de la sesión que registra la recepción (rol «Receptor»). */
  @ManyToOne(() => Usuario, { deleteRule: 'restrict' })
  usuarioRecepcion!: Usuario;

  /** Quien aprobó la tolerancia superada (rol «Aprobador»). */
  @ManyToOne(() => Usuario, { nullable: true, deleteRule: 'restrict' })
  usuarioAprobacion?: Usuario | null;

  @OneToMany(() => LineaRecepcion, (linea) => linea.recepcion, { orphanRemoval: true, orderBy: { id: 'asc' } })
  lineas = new Collection<LineaRecepcion>(this);
}
