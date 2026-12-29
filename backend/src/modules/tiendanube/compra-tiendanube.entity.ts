import type { Opt } from "@mikro-orm/core";
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  Property,
} from "@mikro-orm/decorators/legacy";
import { BaseEntity } from "../../shared/db/base.entity";
import { MontoType } from "../../shared/dinero";
import { NombreMedioPago } from "../medios-pago/medio-pago.entity";
import { Venta } from "../ventas/venta.entity";

/** Estado de una compra de la tienda en el sistema (decisiones de implementación, `COMPRA_TIENDANUBE`). */
export enum EstadoCompraTiendanube {
  /** Registrada como venta pendiente; Tiendanube todavía no informó el pago. */
  PENDIENTE_PAGO = "PENDIENTE_PAGO",
  /** Pago registrado: la venta se completó y descontó el stock. */
  PAGADA = "PAGADA",
  /** No se pudo registrar la venta o su pago; el motivo lo explica. */
  CON_PROBLEMA = "CON_PROBLEMA",
  /** Cancelada o anulada en Tiendanube: su venta quedó cancelada. */
  CANCELADA = "CANCELADA",
  /** Descartada en Integraciones: no se registra como venta. */
  DESCARTADA = "DESCARTADA",
}

/** Forma de entrega de la compra. */
export enum EntregaCompraTiendanube {
  ENVIO = "ENVIO",
  RETIRO = "RETIRO",
}

/**
 * Compra realizada en la tienda online e importada desde Tiendanube. Dato técnico de la integración, fuera del modelo
 * de dominio (decisiones de implementación, `COMPRA_TIENDANUBE`): vincula la orden de Tiendanube con la venta que la
 * registra y conserva lo que se muestra en Integraciones. Los importes, en centavos.
 */
@Entity()
@Index({ properties: ["fechaCompra"] })
export class CompraTiendanube extends BaseEntity {
  /** Identificador de la orden en Tiendanube. */
  @Property({ length: 30, unique: true })
  idExterno!: string;

  /** Número de la compra que ve el comprador. */
  @Property({ length: 30 })
  numero!: string;

  @Enum({ items: () => EstadoCompraTiendanube })
  estado!: EstadoCompraTiendanube;

  /** Venta que registra la compra; vacía si no se pudo registrar. */
  @ManyToOne(() => Venta, { nullable: true, deleteRule: "set null" })
  venta?: Venta | null;

  /** Motivo del problema, si la compra está CON_PROBLEMA. */
  @Property({ type: "string", length: 500, nullable: true })
  motivo?: string | null;

  /** Total cobrado por Tiendanube menos el total de la venta, por el redondeo de los descuentos, en centavos. */
  @Property({ type: "integer", default: 0 })
  diferencia: number & Opt = 0;

  @Property({ length: 150 })
  comprador!: string;

  /** DNI o CUIT del comprador, sin separadores. */
  @Property({ type: "string", length: 20, nullable: true })
  documento?: string | null;

  @Enum({ items: () => EntregaCompraTiendanube })
  entrega!: EntregaCompraTiendanube;

  /** Medio con el que se registra la venta. */
  @Enum({ items: () => NombreMedioPago })
  medioPago!: NombreMedioPago;

  /** Medio de pago tal como lo informa Tiendanube: «Mercado Pago · tarjeta de crédito». */
  @Property({ type: "string", length: 150, nullable: true })
  medioInformado?: string | null;

  /** Total cobrado por Tiendanube, en centavos. */
  @Property({ type: MontoType })
  total!: number;

  @Property({ type: "datetime" })
  fechaCompra!: Date;

  @Property({ type: "datetime", nullable: true })
  fechaPago?: Date | null;

  @Property({ type: "datetime", nullable: true })
  fechaCancelacion?: Date | null;

  /** Nombre de usuario de quien descartó la compra. */
  @Property({ type: "string", length: 60, nullable: true })
  descartadaPor?: string | null;

  /** Última modificación de la orden en Tiendanube que se procesó. */
  @Property({ type: "datetime" })
  fechaActualizacionExterna!: Date;

  /** Resumen de los productos, los importes, el comprador y la entrega de la compra con la que se registró su venta. */
  @Property({ type: "string", length: 64, nullable: true })
  huella?: string | null;

  /**
   * Última modificación de esos datos en Tiendanube posterior al registro de la venta, que no se modifica; vacía si la
   * compra no cambió.
   */
  @Property({ type: "datetime", nullable: true })
  fechaCambioEnTienda?: Date | null;

  /**
   * Estado de sus órdenes de envío en Tiendanube después del último aviso informado (`UNPACKED`, `PACKED`, `DISPATCHED`,
   * `READY_FOR_PICKUP`, `DELIVERED`); vacío si todavía no se informó ninguno (decisiones de implementación,
   * `ENVIO_TIENDANUBE`).
   */
  @Property({ type: "string", length: 30, nullable: true })
  estadoEnvioEnTienda?: string | null;

  /** Cuándo la compra que se retira en el local quedó lista para retirar. */
  @Property({ type: "datetime", nullable: true })
  fechaListaParaRetirar?: Date | null;

  /** Nombre de usuario de quien la marcó lista para retirar. */
  @Property({ type: "string", length: 60, nullable: true })
  listaParaRetirarPor?: string | null;

  /** Cuándo se registró el retiro en el local. */
  @Property({ type: "datetime", nullable: true })
  fechaRetiro?: Date | null;

  /** Nombre de usuario de quien registró el retiro. */
  @Property({ type: "string", length: 60, nullable: true })
  retiroRegistradoPor?: string | null;
}
