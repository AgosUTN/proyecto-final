import type { Opt } from '@mikro-orm/core';
import { Entity, Enum, Index, ManyToOne, OneToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Comprobante } from '../comprobantes/comprobante.entity';
import { LineaVenta } from '../ventas/linea-venta.entity';
import { Evaluacion } from './evaluacion.entity';

/** Motivos de una devolución (decisiones de implementación, DEVOLUCIÓN). Los tres primeros son imputables al negocio. */
export enum MotivoDevolucion {
  DEFECTO_FABRICACION = 'DEFECTO_FABRICACION',
  PRODUCTO_EQUIVOCADO = 'PRODUCTO_EQUIVOCADO',
  DANADO_EN_ENVIO = 'DANADO_EN_ENVIO',
  CAMBIO_OPINION = 'CAMBIO_OPINION',
  OTRO = 'OTRO',
}

/** Estados de una devolución (RNS-DEV-06) y sus transiciones (RNS-DEV-08). */
export enum EstadoDevolucion {
  SOLICITADA = 'SOLICITADA',
  PENDIENTE_APROBACION = 'PENDIENTE_APROBACION',
  APROBADA = 'APROBADA',
  RECHAZADA = 'RECHAZADA',
  RECIBIDA = 'RECIBIDA',
  RECHAZADA_EN_RECEPCION = 'RECHAZADA_EN_RECEPCION',
  PROCESADA = 'PROCESADA',
}

/** Métodos de reintegro (RNS-DEV-04 y CUU10.3; decisiones de implementación, DEVOLUCIÓN). */
export enum MetodoDevolucion {
  DINERO_EFECTIVO = 'DINERO_EFECTIVO',
  CREDITO_TIENDA = 'CREDITO_TIENDA',
  TRANSFERENCIA_BANCARIA = 'TRANSFERENCIA_BANCARIA',
  CUPON = 'CUPON',
  MERCADO_LIBRE_REVERSAL = 'MERCADO_LIBRE_REVERSAL',
  REINTEGRO_PROCESADOR = 'REINTEGRO_PROCESADOR',
  /** La compra de la tienda online se reintegra en Tiendanube: el sistema lo indica y registra que se hizo. */
  TIENDA_ONLINE = 'TIENDA_ONLINE',
}

/** Motivos imputables al negocio: sin plazo (RNS-DEV-07) y con reembolso del envío propuesto (RNS-DEV-09). */
export const MOTIVOS_IMPUTABLES: readonly MotivoDevolucion[] = [
  MotivoDevolucion.DEFECTO_FABRICACION,
  MotivoDevolucion.PRODUCTO_EQUIVOCADO,
  MotivoDevolucion.DANADO_EN_ENVIO,
];

/** Estados que no cuentan para el tope de la línea ni para el envío reembolsado (RNS-DEV-01, 03 y 09). */
export const ESTADOS_RECHAZADOS: readonly EstadoDevolucion[] = [
  EstadoDevolucion.RECHAZADA,
  EstadoDevolucion.RECHAZADA_EN_RECEPCION,
];

/**
 * Devolución de una línea de venta (modelo de dominio, DEVOLUCIÓN; decisiones de implementación, DEVOLUCIÓN). Su número
 * es el identificador («D-00012»). Como evento de negocio, no se audita (RNS-AUD-05) y no se elimina: se rechaza.
 */
@Entity()
@Index({ properties: ['estado'] })
export class Devolucion extends BaseEntity {
  /** RNS-DEV-02: una sola línea de venta. */
  @ManyToOne(() => LineaVenta)
  lineaVenta!: LineaVenta;

  @Property({ type: 'integer' })
  cantidadDevuelta!: number;

  /** Importe de la devolución dividido por la cantidad, en centavos. Informativo. */
  @Property({ type: MontoType })
  precioUnitarioReembolso!: number;

  /** Lo que pagó el cliente por las unidades devueltas, con su IVA, en centavos (RNS-DEV-05). */
  @Property({ type: MontoType })
  importeReembolso!: number;

  /** Envío que reintegra la devolución, en centavos (RNS-DEV-09). 0 si no lo reembolsa. */
  @Property({ type: MontoType, default: 0 })
  importeEnvioReembolsado: number & Opt = 0;

  /**
   * Parte del reintegro que cancela cuotas pendientes de una venta mayorista, en centavos. Se reintegra en dinero solo
   * el resto (decisiones de implementación, DEVOLUCIÓN). Se calcula al procesarla.
   */
  @Property({ type: MontoType, default: 0 })
  importeImputadoCuotas: number & Opt = 0;

  @Enum({ items: () => MotivoDevolucion })
  motivo!: MotivoDevolucion;

  @Property({ type: 'datetime' })
  fechaDevolucion: Date & Opt = new Date();

  @Enum({ items: () => MetodoDevolucion })
  metodoDevolucion!: MetodoDevolucion;

  @Enum({ items: () => EstadoDevolucion })
  estado!: EstadoDevolucion;

  /** Si la mercadería recibida vuelve a la venta (CUU10.2). Nulo hasta la recepción. */
  @Property({ type: 'boolean', nullable: true })
  aptoReingreso?: boolean | null;

  /** Obligatorias si la mercadería no es apta o si se rechaza en la recepción. */
  @Property({ type: 'string', length: 500, nullable: true })
  observacionesRecepcion?: string | null;

  /** Referencia del reintegro: la del procesador de pagos o la que informa el empleado (transferencia). */
  @Property({ type: 'string', length: 100, nullable: true })
  referenciaReintegro?: string | null;

  /**
   * El procesador de pagos no concretó el reintegro de la devolución procesada: se solicita de nuevo o se registra por
   * otro método (decisiones de implementación, DEVOLUCIÓN). La nota de crédito ya está emitida.
   */
  @Property({ type: 'boolean', default: false })
  reintegroPendiente: boolean & Opt = false;

  /** Fecha y hora del reintegro, al quedar PROCESADA. */
  @Property({ type: 'datetime', nullable: true })
  fechaProcesamiento?: Date | null;

  /** Nota de crédito de la devolución (RNS-DEV-10). Queda vacía si se anula antes de que ARCA la autorice. */
  @ManyToOne(() => Comprobante, { nullable: true, deleteRule: 'set null' })
  comprobante?: Comprobante | null;

  @OneToOne(() => Evaluacion, (evaluacion) => evaluacion.devolucion, { nullable: true })
  evaluacion?: Evaluacion | null;
}

/** «D-00012»: número de gestión de la devolución (CUU10.1). */
export function numeroDeDevolucion(id: number): string {
  return `D-${String(id).padStart(5, '0')}`;
}
