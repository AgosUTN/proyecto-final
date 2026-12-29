import type { Opt } from "@mikro-orm/core";
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  Property,
} from "@mikro-orm/decorators/legacy";
import { BaseEntity } from "../../shared/db/base.entity";
import { CompraTiendanube } from "./compra-tiendanube.entity";

/** Aviso sobre la entrega de la compra (decisiones de implementación, `ENVIO_TIENDANUBE`). */
export enum TipoAvisoEnvio {
  PREPARADO = "PREPARADO",
  DESPACHADO = "DESPACHADO",
  /** El código de seguimiento cambió después del despacho. */
  SEGUIMIENTO = "SEGUIMIENTO",
  NO_ENTREGADO = "NO_ENTREGADO",
  /** El pedido no entregado salió de nuevo. */
  REINTENTO = "REINTENTO",
  ENTREGADO = "ENTREGADO",
  LISTO_PARA_RETIRAR = "LISTO_PARA_RETIRAR",
  RETIRADO = "RETIRADO",
}

/**
 * Aviso sobre la entrega de una compra de la tienda que se informa a Tiendanube: la preparación, el despacho, la entrega
 * y el retiro en el local. Dato técnico de la integración, fuera del modelo de dominio (decisiones de implementación,
 * `ENVIO_TIENDANUBE`). Se registra con el cambio en el sistema y lo informa el sincronizador, en el orden en que
 * ocurrieron; uno que no se pudo informar conserva el motivo y se reintenta.
 */
@Entity()
@Index({ properties: ["fechaInformado", "proximoIntento"] })
export class AvisoEnvioTiendanube extends BaseEntity {
  @ManyToOne(() => CompraTiendanube, { deleteRule: "cascade" })
  compra!: CompraTiendanube;

  @Enum({ items: () => TipoAvisoEnvio })
  tipo!: TipoAvisoEnvio;

  /** Código de seguimiento del operador, en el despacho y en su corrección. */
  @Property({ type: "string", length: 100, nullable: true })
  codigoSeguimiento?: string | null;

  /** Cuándo ocurrió en el sistema. */
  @Property({ type: "datetime" })
  fechaHecho!: Date;

  /** Cuándo lo aceptó Tiendanube; vacía mientras está pendiente. */
  @Property({ type: "datetime", nullable: true })
  fechaInformado?: Date | null;

  /** Intentos fallidos. */
  @Property({ type: "integer", default: 0 })
  intentos: number & Opt = 0;

  @Property({ type: "datetime", nullable: true })
  fechaUltimoIntento?: Date | null;

  /** Motivo por el que no se pudo informar en el último intento. */
  @Property({ type: "string", length: 500, nullable: true })
  motivo?: string | null;

  /** Desde cuándo se reintenta, con una espera creciente después de cada falla. */
  @Property({ type: "datetime", nullable: true })
  proximoIntento?: Date | null;
}
