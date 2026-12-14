import { Collection, DecimalType, type Opt } from '@mikro-orm/core';
import { Entity, Enum, ManyToOne, OneToMany, OneToOne, Property, Unique } from '@mikro-orm/decorators/legacy';
import { CondicionIva } from '../../shared/condicion-iva';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { TipoDocumento } from '../../shared/tipo-documento';
import { Venta } from '../ventas/venta.entity';
import { NotaCredito } from './nota-credito.entity';

/** Tipos de comprobante (RNS-CMP-03). La nota de débito no se emite (decisiones de implementación, COMPROBANTE). */
export enum TipoComprobante {
  FACTURA = 'FACTURA',
  NOTA_CREDITO = 'NOTA_CREDITO',
  NOTA_DEBITO = 'NOTA_DEBITO',
  TICKET = 'TICKET',
}

/** Letras del modelo de dominio; el ticket lleva NO_APLICA (decisiones de implementación, COMPROBANTE). */
export enum LetraComprobante {
  A = 'A',
  B = 'B',
  C = 'C',
  E = 'E',
  NO_APLICA = 'NO_APLICA',
}

export enum MonedaComprobante {
  ARS = 'ARS',
}

/** Autorización de ARCA (RNS-CMP-06). */
export enum TipoAutorizacion {
  CAE = 'CAE',
  CAEA = 'CAEA',
  SIN_AUTORIZACION = 'SIN_AUTORIZACION',
}

/**
 * Comprobante de una venta (modelo de dominio, COMPROBANTE): ticket, factura o nota. La numeración es única y
 * secuencial por punto de venta, tipo y letra (RNS-CMP-07). La relación con la devolución se incorpora con ese módulo.
 */
@Entity()
@Unique({ properties: ['puntoVenta', 'tipo', 'letra', 'numero'] })
export class Comprobante extends BaseEntity {
  @ManyToOne(() => Venta)
  venta!: Venta;

  /** Solo en las notas: el comprobante original de la misma venta (RNS-CMP-02). */
  @ManyToOne(() => Comprobante, { nullable: true })
  comprobanteOriginal?: Comprobante | null;

  @OneToMany(() => Comprobante, (nota) => nota.comprobanteOriginal)
  notas = new Collection<Comprobante>(this);

  /** Solo en una nota de crédito parcial: lo que acredita (decisiones de implementación, COMPROBANTE). */
  @OneToOne(() => NotaCredito, (nota) => nota.comprobante, { nullable: true })
  notaCredito?: NotaCredito | null;

  @Enum({ items: () => TipoComprobante })
  tipo!: TipoComprobante;

  @Enum({ items: () => LetraComprobante })
  letra!: LetraComprobante;

  @Property({ type: 'datetime' })
  fechaEmision: Date & Opt = new Date();

  /** Última edición de la venta que modificó el ticket (decisiones de implementación, COMPROBANTE). */
  @Property({ type: 'datetime', nullable: true })
  fechaCorreccion?: Date | null;

  /** CUIT del negocio, con once dígitos (RNS-CMP-05). */
  @Property({ length: 11 })
  cuitEmisor!: string;

  /** Clave del archivo PDF en el almacenamiento configurado (convenciones, sección 7.6). */
  @Property({ type: 'string', length: 200, nullable: true })
  archivoPdf?: string | null;

  @Property({ type: 'integer' })
  puntoVenta!: number;

  @Property({ type: 'integer' })
  numero!: number;

  /** En centavos, como los demás importes (RNS-CMP-04). */
  @Property({ type: MontoType })
  importeNeto!: number;

  @Property({ type: MontoType })
  importeExento!: number;

  @Property({ type: MontoType })
  importeIva!: number;

  @Property({ type: MontoType })
  importeTotal!: number;

  @Enum({ items: () => MonedaComprobante, default: MonedaComprobante.ARS })
  moneda: MonedaComprobante & Opt = MonedaComprobante.ARS;

  /** En pesos, la cotización es 1. */
  @Property({ type: new DecimalType('number'), precision: 12, scale: 6, default: 1 })
  cotizacion: number & Opt = 1;

  @Property({ type: 'string', length: 11, nullable: true })
  cuitReceptor?: string | null;

  @Property({ type: 'string', length: 150, nullable: true })
  razonSocialReceptor?: string | null;

  @Enum({ items: () => CondicionIva, nullable: true })
  condicionIvaReceptor?: CondicionIva | null;

  /** Identifica al comprador sin CUIT, junto con su número (decisiones de implementación, COMPROBANTE). */
  @Enum({ items: () => TipoDocumento, nullable: true })
  tipoDocumentoReceptor?: TipoDocumento | null;

  @Property({ type: 'string', length: 20, nullable: true })
  numeroDocumentoReceptor?: string | null;

  /** Domicilio comercial del receptor (RG 1415). */
  @Property({ type: 'string', length: 255, nullable: true })
  domicilioReceptor?: string | null;

  @Enum({ items: () => TipoAutorizacion, nullable: true })
  tipoAutorizacion?: TipoAutorizacion | null;

  @Property({ type: 'string', length: 20, nullable: true })
  codigoAutorizacion?: string | null;

  /** Fecha sin hora, como `2026-12-31`. */
  @Property({ type: 'date', nullable: true })
  fechaVencimientoAutorizacion?: string | null;

  /**
   * Motivo con el que ARCA rechazó la autorización de un comprobante pendiente (decisiones de implementación,
   * COMPROBANTE). Se borra cuando ARCA lo autoriza.
   */
  @Property({ type: 'string', length: 500, nullable: true })
  motivoRechazoAutorizacion?: string | null;
}
