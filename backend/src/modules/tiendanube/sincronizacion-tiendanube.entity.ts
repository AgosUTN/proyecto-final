import type { Opt } from "@mikro-orm/core";
import { Entity, Property } from "@mikro-orm/decorators/legacy";
import { BaseEntity } from "../../shared/db/base.entity";

/**
 * Configuración y estado de la sincronización con Tiendanube (fila única). Dato técnico de la integración, fuera del
 * modelo de dominio (decisiones de implementación, `PUBLICACION_TIENDANUBE`). Los parámetros empiezan vacíos.
 */
@Entity()
export class SincronizacionTiendanube extends BaseEntity {
  /** Si la sincronización se realiza sola: importa las compras, si está activo, y envía los productos con cambios. */
  @Property({ type: "boolean", default: false })
  automatica: boolean & Opt = false;

  /** Minutos entre dos sincronizaciones automáticas, la misma para productos y compras; obligatoria para activarla. */
  @Property({ type: "integer", nullable: true })
  frecuenciaMinutos?: number | null;

  /** Unidades que se descuentan del stock disponible al publicarlo; vacío no descuenta. */
  @Property({ type: "integer", nullable: true })
  stockSeguridad?: number | null;

  /** Hora de la actualización diaria en Argentina (`HH:MM`); vacía, no se realiza. */
  @Property({ type: "string", length: 5, nullable: true })
  horaDiaria?: string | null;

  /** Último envío automático o solicitado. */
  @Property({ type: "datetime", nullable: true })
  ultimaEjecucion?: Date | null;

  /** Última sincronización automática: desde ella se cuenta la frecuencia. Un envío solicitado no la posterga. */
  @Property({ type: "datetime", nullable: true })
  ultimaAutomatica?: Date | null;

  /** Día de Argentina (`AAAA-MM-DD`) de la última actualización diaria. */
  @Property({ type: "string", length: 10, nullable: true })
  ultimaActualizacionDiaria?: string | null;

  /** Cantidad de productos del último envío solicitado desde Integraciones, para informar su avance. */
  @Property({ type: "integer", default: 0 })
  loteTotal: number & Opt = 0;

  @Property({ type: "datetime", nullable: true })
  ultimaVerificacion?: Date | null;

  /** Resultado de la última verificación de la tienda, en JSON. */
  @Property({ type: "text", nullable: true })
  resultadoVerificacion?: string | null;

  /** Si las compras de la tienda se importan como ventas. */
  @Property({ type: "boolean", default: false })
  importarCompras: boolean & Opt = false;

  /** Día de Argentina (`AAAA-MM-DD`) desde el que se importan las compras; las anteriores no se importan. */
  @Property({ type: "string", length: 10, nullable: true })
  importarDesde?: string | null;

  @Property({ type: "datetime", nullable: true })
  ultimaImportacion?: Date | null;

  /** Última modificación de una compra ya procesada: la próxima importación lee desde ahí. */
  @Property({ type: "datetime", nullable: true })
  cursorCompras?: Date | null;
}
