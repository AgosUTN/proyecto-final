import { Collection, type Opt } from '@mikro-orm/core';
import { Embedded, Entity, Enum, Index, ManyToOne, OneToMany, Property } from '@mikro-orm/decorators/legacy';
import { CondicionIva } from '../../shared/condicion-iva';
import { Auditada } from '../../shared/db/auditada';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Direccion } from '../../shared/direccion';
import { TipoDocumento, TipoDocumentoDestinatario } from '../../shared/tipo-documento';
import { CanalVenta } from '../canales-venta/canal-venta.entity';
import { ClienteMayorista } from '../clientes-mayoristas/cliente-mayorista.entity';
import { Comprobante } from '../comprobantes/comprobante.entity';
import { MedioPago } from '../medios-pago/medio-pago.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { Cuota } from './cuota.entity';
import { EdicionVenta } from './edicion-venta.entity';
import { contextoEdicion } from './edicion.contexto';
import { LineaVenta } from './linea-venta.entity';

/** Estados de una venta y sus transiciones (RNS-VENTA-05). */
export enum EstadoVenta {
  PENDIENTE = 'PENDIENTE',
  COMPLETADA = 'COMPLETADA',
  ENTREGADA = 'ENTREGADA',
  CANCELADA = 'CANCELADA',
  DEVOLUCION_PARCIAL = 'DEVOLUCION_PARCIAL',
  DEVOLUCION_TOTAL = 'DEVOLUCION_TOTAL',
}

/** Situación de la factura de una venta, independiente de su estado (decisiones de implementación, VENTA). */
export enum EstadoFacturacion {
  FACTURADA = 'FACTURADA',
  PENDIENTE_FACTURACION = 'PENDIENTE_FACTURACION',
  SIN_FACTURAR = 'SIN_FACTURAR',
}

/**
 * Transacción de venta (modelo de dominio, VENTA). Es el todo de sus líneas y cuotas. Sus totales quedan congelados al
 * registrarla (RNS-VENTA-07), salvo que se edite. Como evento de negocio, solo se audita su edición (RNS-AUD-05;
 * decisiones de implementación, OBJETO_AUDITORIA) y no se elimina: se cancela (RNS-VENTA-16). Su número es el identificador. La relación con el pedido se incorpora con ese módulo.
 */
@Entity()
@Auditada('VENTA', { cuando: contextoEdicion.enCurso })
@Index({ properties: ['fechaVenta'] })
export class Venta extends BaseEntity {
  @Property({ type: 'datetime' })
  fechaVenta: Date & Opt = new Date();

  /**
   * Momento en que la venta se completó: desde ahí corre el plazo para editarla (decisiones de implementación, VENTA).
   * Las ventas anteriores al atributo no lo tienen.
   */
  @Property({ type: 'datetime', nullable: true })
  fechaCompletada?: Date | null;

  /** Suma de precio por cantidad de las líneas, en centavos (RNS-VENTA-14). */
  @Property({ type: MontoType })
  totalBruto!: number;

  /** Suma de los importes descontados en las líneas, en centavos. */
  @Property({ type: MontoType })
  totalDescuentos!: number;

  /** IVA de la venta, en centavos: se suma al total o es el contenido en los precios, según los datos fiscales. */
  @Property({ type: MontoType })
  totalImpuestos!: number;

  /** Envío cobrado al cliente, en centavos; 0 sin pedido o con envío gratuito (RNS-VENTA-12). */
  @Property({ type: MontoType })
  totalEnvio!: number;

  /** Total cobrado, en centavos. */
  @Property({ type: MontoType })
  totalNeto!: number;

  @Enum({ items: () => EstadoVenta })
  estado!: EstadoVenta;

  @Enum({ items: () => EstadoFacturacion })
  estadoFacturacion!: EstadoFacturacion;

  /** Once dígitos, sin guiones. Lo toma la factura, aunque se emita más adelante (RNS-CMP-05). */
  @Property({ type: 'string', length: 11, nullable: true })
  cuitReceptor?: string | null;

  @Property({ type: 'string', length: 150, nullable: true })
  razonSocialReceptor?: string | null;

  @Enum({ items: () => CondicionIva, nullable: true })
  condicionIvaReceptor?: CondicionIva | null;

  /** Identifica al comprador sin CUIT, junto con su número (decisiones de implementación, VENTA). */
  @Enum({ items: () => TipoDocumento, nullable: true })
  tipoDocumentoReceptor?: TipoDocumento | null;

  @Property({ type: 'string', length: 20, nullable: true })
  numeroDocumentoReceptor?: string | null;

  /** Domicilio comercial del comprador, que exige la factura a quien no es consumidor final (RG 1415). */
  @Property({ type: 'string', length: 255, nullable: true })
  domicilioReceptor?: string | null;

  /**
   * Días de arrepentimiento de una venta a distancia, según la política vigente al registrarla (decisiones de
   * implementación, VENTA). `null` en las demás.
   */
  @Property({ type: 'integer', nullable: true })
  diasArrepentimiento?: number | null;

  /**
   * Motivo del último rechazo de ARCA al emitir la factura de la venta, que no consumió número. Se borra al facturarla
   * (decisiones de implementación, VENTA).
   */
  @Property({ type: 'string', length: 500, nullable: true })
  motivoRechazoFactura?: string | null;

  /**
   * Datos de entrega de una venta registrada con envío (CUU12.1; decisiones de implementación, VENTA). Llevan los
   * nombres de `PEDIDO`, que los copia al crearse. Sin ellos, la venta se retira en el local y no lleva pedido.
   */
  @Property({ type: 'string', length: 150, nullable: true })
  nombreDestinatario?: string | null;

  @Property({ type: 'string', length: 30, nullable: true })
  telefonoContacto?: string | null;

  @Embedded(() => Direccion, { nullable: true })
  direccionDestino?: Direccion | null;

  /** Opcionales: `email_destinatario`, `tipo_documento` y `numero_documento` de `PEDIDO`, que los copia. */
  @Property({ type: 'string', length: 254, nullable: true })
  emailDestinatario?: string | null;

  @Enum({ items: () => TipoDocumentoDestinatario, nullable: true })
  tipoDocumentoDestinatario?: TipoDocumentoDestinatario | null;

  @Property({ type: 'string', length: 20, nullable: true })
  numeroDocumentoDestinatario?: string | null;

  /** RNS-VENTA-02: exactamente un canal. */
  @ManyToOne(() => CanalVenta)
  canal!: CanalVenta;

  /** RNS-VENTA-03: exactamente un medio de pago. */
  @ManyToOne(() => MedioPago)
  medioPago!: MedioPago;

  /** Usuario cliente: solo en las ventas de la tienda online (RNS-VENTA-06). */
  @ManyToOne(() => Usuario, { nullable: true })
  cliente?: Usuario | null;

  /** Empleado que registró la venta; las ventas automáticas no lo tienen (RNS-VENTA-06). */
  @ManyToOne(() => Usuario, { nullable: true })
  vendedor?: Usuario | null;

  /** Obligatorio en las ventas mayoristas (RNS-VENTA-06/09; decisiones de implementación, VENTA). */
  @ManyToOne(() => ClienteMayorista, { nullable: true })
  clienteMayorista?: ClienteMayorista | null;

  @OneToMany(() => LineaVenta, (linea) => linea.venta, { orphanRemoval: true })
  lineas = new Collection<LineaVenta>(this);

  /** RNS-CUO-01: al menos una. */
  @OneToMany(() => Cuota, (cuota) => cuota.venta, { orphanRemoval: true })
  cuotas = new Collection<Cuota>(this);

  @OneToMany(() => Comprobante, (comprobante) => comprobante.venta)
  comprobantes = new Collection<Comprobante>(this);

  @OneToMany(() => EdicionVenta, (edicion) => edicion.venta)
  ediciones = new Collection<EdicionVenta>(this);
}

/** Líneas que forman parte de la venta: las que quitó una edición solo se conservan por sus movimientos de stock. */
export function lineasDe(venta: Venta): LineaVenta[] {
  return venta.lineas.getItems().filter((linea) => !linea.quitada);
}
