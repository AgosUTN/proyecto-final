import { Collection, DecimalType } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToMany,
  ManyToOne,
  OneToMany,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { CondicionPago } from '../condiciones-pago/condicion-pago.entity';
import { OrdenCompra } from '../ordenes-compra/orden-compra.entity';
import { Proveedor } from '../proveedores/proveedor.entity';
import { RecepcionMercaderia } from '../recepciones/recepcion-mercaderia.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

export enum TipoComprobanteProveedor {
  FACTURA = 'FACTURA',
  NOTA_CREDITO = 'NOTA_CREDITO',
}

export enum LetraComprobanteProveedor {
  A = 'A',
  B = 'B',
  C = 'C',
}

/** Estados de un comprobante (decisiones de implementación, COMPROBANTE_PROVEEDOR). */
export enum EstadoComprobanteProveedor {
  PENDIENTE = 'PENDIENTE',
  OBSERVADO = 'OBSERVADO',
  IMPUTADO = 'IMPUTADO',
  ANULADO = 'ANULADO',
}

/** Por qué un comprobante no puede anularse (decisiones de implementación, COMPROBANTE_PROVEEDOR). */
export enum ImpedimentoAnulacion {
  /** Tiene algún compromiso pagado. */
  CON_PAGOS = 'CON_PAGOS',
  /** Tiene notas de crédito vigentes: primero se anulan las notas. */
  CON_NOTAS = 'CON_NOTAS',
  /** Tiene remitos registrados contra ella, que quedarían sin consumir la orden: se corrige con notas de crédito. */
  CON_REMITOS = 'CON_REMITOS',
  /** El saldo a favor que generó la nota ya se usó. */
  SALDO_UTILIZADO = 'SALDO_UTILIZADO',
}

/**
 * Factura o nota de crédito que emite un proveedor (modelo de dominio, COMPROBANTE_PROVEEDOR). Es el todo de sus
 * líneas. No se edita: solo cambia de estado. Como documento de compra, no se audita (RNS-AUD-02).
 */
@Entity()
@Unique({ properties: ['proveedor', 'tipo', 'letra', 'puntoVenta', 'numero'] })
@Index({ properties: ['fechaEmision'] })
@Index({ properties: ['estado'] })
export class ComprobanteProveedor extends BaseEntity {
  @Enum({ items: () => TipoComprobanteProveedor })
  tipo!: TipoComprobanteProveedor;

  @Enum({ items: () => LetraComprobanteProveedor })
  letra!: LetraComprobanteProveedor;

  /** Punto de venta del proveedor, de 1 a 99999. */
  @Property({ type: 'integer' })
  puntoVenta!: number;

  /** De 1 a 99999999. */
  @Property({ type: 'integer' })
  numero!: number;

  /** Día del documento fiscal (`2026-12-12`). De él se cuentan los vencimientos de las cuotas. */
  @Property({ type: 'date' })
  fechaEmision!: string;

  /** Importes copiados del comprobante, en centavos. El sistema controla sus sumas; no calcula el IVA. */
  @Property({ type: MontoType })
  importeNeto!: number;

  @Property({ type: MontoType })
  importeIva!: number;

  @Property({ type: MontoType })
  importeExento!: number;

  @Property({ type: MontoType })
  importePercepciones!: number;

  @Property({ type: MontoType })
  importeTotal!: number;

  @Property({ type: 'string', length: 14, nullable: true })
  cae?: string | null;

  @Property({ type: 'date', nullable: true })
  fechaVencimientoCae?: string | null;

  /** Clave del comprobante escaneado en el almacenamiento (convenciones, sección 7.6). Se adjunta una sola vez. */
  @Property({ type: 'string', length: 255, nullable: true })
  archivo?: string | null;

  @Enum({ items: () => EstadoComprobanteProveedor })
  estado!: EstadoComprobanteProveedor;

  /** Plan de pago: copia de la orden o de la condición elegida. Solo en las facturas. */
  @Property({ type: 'integer', nullable: true })
  cantidadCuotas?: number | null;

  @Property({ type: 'integer', nullable: true })
  diasPrimeraCuota?: number | null;

  @Property({ type: 'integer', nullable: true })
  diasEntreCuotas?: number | null;

  /** Copia de la orden o del proveedor. Solo en las facturas (RNS-CPG-05). */
  @Property({ type: new DecimalType('number'), precision: 5, scale: 2, nullable: true })
  tasaInteresMoraAnual?: number | null;

  /** Aprobación de una tolerancia superada; nulos si la factura no supera ninguna. */
  @Property({ type: 'datetime', nullable: true })
  fechaAprobacion?: Date | null;

  @Property({ type: 'text', nullable: true })
  motivoAprobacion?: string | null;

  @ManyToOne(() => Proveedor, { deleteRule: 'restrict' })
  proveedor!: Proveedor;

  /**
   * Orden que consume la factura que llegó antes que el remito, o la de una factura de servicios. Nula en una factura
   * asociada con remitos (su orden es la de las líneas de orden que cubre), en una sin orden y en las notas de crédito.
   */
  @ManyToOne(() => OrdenCompra, { nullable: true, deleteRule: 'restrict' })
  orden?: OrdenCompra | null;

  /** Condición de la orden o la elegida sin orden; rigen los valores copiados. Nula en las notas de crédito. */
  @ManyToOne(() => CondicionPago, { nullable: true, deleteRule: 'restrict' })
  condicionPago?: CondicionPago | null;

  /** Factura que acredita una nota de crédito (rol «Factura_Original»). */
  @ManyToOne(() => ComprobanteProveedor, { nullable: true, deleteRule: 'restrict' })
  facturaOriginal?: ComprobanteProveedor | null;

  /**
   * Remitos asociados. Con `orden`, son los que llegaron después y se registraron contra la factura; sin ella, los que
   * la factura invocó al registrarse.
   */
  @ManyToMany(() => RecepcionMercaderia, (recepcion) => recepcion.facturas, { owner: true, orderBy: { id: 'asc' } })
  recepciones = new Collection<RecepcionMercaderia>(this);

  /** Quien registró el comprobante (rol «Registrador»). */
  @ManyToOne(() => Usuario, { deleteRule: 'restrict' })
  usuarioRegistro!: Usuario;

  /** Quien aprobó la tolerancia superada (rol «Aprobador»). */
  @ManyToOne(() => Usuario, { nullable: true, deleteRule: 'restrict' })
  usuarioAprobacion?: Usuario | null;

  @OneToMany(() => LineaComprobanteProveedor, (linea) => linea.comprobante, {
    orphanRemoval: true,
    orderBy: { id: 'asc' },
  })
  lineas = new Collection<LineaComprobanteProveedor>(this);
}
