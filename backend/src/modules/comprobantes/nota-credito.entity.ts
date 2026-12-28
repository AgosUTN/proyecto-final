import { Collection } from '@mikro-orm/core';
import { Entity, Enum, ManyToOne, OneToMany, OneToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Usuario } from '../usuarios/usuario.entity';
import { LineaVenta } from '../ventas/linea-venta.entity';
import { Comprobante } from './comprobante.entity';

/** Qué acredita una nota de crédito parcial. */
export enum ClaseNotaCredito {
  /** Unidades que devuelve el cliente y, si corresponde, el envío. */
  DEVOLUCION = 'DEVOLUCION',
  /** Un importe, sin devolución de productos. */
  AJUSTE = 'AJUSTE',
}

/** Motivo de una nota de crédito parcial: los de una devolución (RNS-DEV-06) y los de un ajuste. */
export enum MotivoNotaCredito {
  DEFECTO_FABRICACION = 'DEFECTO_FABRICACION',
  PRODUCTO_EQUIVOCADO = 'PRODUCTO_EQUIVOCADO',
  DANADO_EN_ENVIO = 'DANADO_EN_ENVIO',
  CAMBIO_OPINION = 'CAMBIO_OPINION',
  DESCUENTO = 'DESCUENTO',
  BONIFICACION = 'BONIFICACION',
  DIFERENCIA_PRECIO = 'DIFERENCIA_PRECIO',
  OTRO = 'OTRO',
}

/** Cómo se devuelve el dinero al cliente (RNS-DEV-04). */
export enum FormaReintegro {
  DINERO_EFECTIVO = 'DINERO_EFECTIVO',
  TRANSFERENCIA_BANCARIA = 'TRANSFERENCIA_BANCARIA',
  /** Lo reintegra el procesador de pagos al medio de pago original. */
  REINTEGRO_PROCESADOR = 'REINTEGRO_PROCESADOR',
  /** Se reintegra en Tiendanube, que cobró la compra. */
  TIENDA_ONLINE = 'TIENDA_ONLINE',
}

/** Importe que una nota descontó de una cuota sin cobrar de una venta mayorista, en centavos. */
export interface AcreditacionDeCuota {
  cuotaId: number;
  importe: number;
}

/**
 * Lo que acredita una nota de crédito parcial. Dato técnico, fuera del modelo de dominio (decisiones de implementación,
 * COMPROBANTE, «Nota de crédito parcial»). La nota por la cancelación de la venta no lo lleva. Importes en centavos.
 */
@Entity()
export class NotaCredito extends BaseEntity {
  @OneToOne(() => Comprobante, (comprobante) => comprobante.notaCredito, { owner: true })
  comprobante!: Comprobante;

  @ManyToOne(() => Usuario)
  usuario!: Usuario;

  @Enum({ items: () => ClaseNotaCredito })
  clase!: ClaseNotaCredito;

  @Enum({ items: () => MotivoNotaCredito })
  motivo!: MotivoNotaCredito;

  /** Figura en el comprobante. Obligatorio en un ajuste. */
  @Property({ type: 'string', length: 255, nullable: true })
  detalle?: string | null;

  /** Lo que se acredita del envío, con su IVA. */
  @Property({ type: MontoType, default: 0 })
  importeEnvio!: number;

  /** Lo que se descontó de las cuotas sin cobrar de una venta mayorista. */
  @Property({ type: 'json' })
  cuotas!: AcreditacionDeCuota[];

  /** Lo que se devuelve al cliente: el total de la nota menos lo descontado de sus cuotas. */
  @Property({ type: MontoType })
  importeReintegro!: number;

  /** `null` si no hay nada que devolver. */
  @Enum({ items: () => FormaReintegro, nullable: true })
  formaReintegro?: FormaReintegro | null;

  /** `null` mientras el reintegro está pendiente, porque el procesador de pagos no lo concretó. */
  @Property({ type: 'datetime', nullable: true })
  fechaReintegro?: Date | null;

  /** Identificador del reintegro en el procesador de pagos. */
  @Property({ type: 'string', length: 100, nullable: true })
  referenciaReintegro?: string | null;

  @OneToMany(() => LineaNotaCredito, (linea) => linea.nota)
  lineas = new Collection<LineaNotaCredito>(this);
}

/** Unidades de una línea de venta que acredita una nota de crédito. */
@Entity()
export class LineaNotaCredito extends BaseEntity {
  @ManyToOne(() => NotaCredito)
  nota!: NotaCredito;

  @ManyToOne(() => LineaVenta)
  lineaVenta!: LineaVenta;

  /** Unidades que devuelve el cliente. */
  @Property({ type: 'integer' })
  cantidad!: number;

  /** De las devueltas, las que vuelven al stock disponible. */
  @Property({ type: 'integer' })
  cantidadAlStock!: number;

  /** Lo que pagó el cliente por esas unidades, con su IVA, en centavos. */
  @Property({ type: MontoType })
  importe!: number;
}

/** El reintegro de la nota no se concretó y debe resolverse. */
export function tieneReintegroPendiente(nota: NotaCredito): boolean {
  return nota.importeReintegro > 0 && !nota.fechaReintegro;
}
