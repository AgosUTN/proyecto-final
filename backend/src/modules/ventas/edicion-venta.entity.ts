import type { Opt } from '@mikro-orm/core';
import { Entity, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { Usuario } from '../usuarios/usuario.entity';
import { Venta } from './venta.entity';

/** Dato que modificó una edición, con sus valores escritos como se muestran. */
export interface CambioDeVenta {
  /** Nombre del dato: «Medio de pago», «Cantidad». */
  dato: string;
  /** Producto al que corresponde: «Copa de vino Rigolleau (Ámbar, 350 ml)»; `null` en los datos de la venta. */
  detalle: string | null;
  /** `null` si el dato no tenía valor o si el producto se agregó. */
  anterior: string | null;
  /** `null` si el dato quedó sin valor o si el producto se quitó. */
  nuevo: string | null;
}

/**
 * Edición de una venta. Dato técnico, fuera del modelo de dominio (decisiones de implementación, VENTA): es lo que
 * muestra el historial de cambios del detalle. Inmutable. Los importes, en centavos.
 */
@Entity()
export class EdicionVenta extends BaseEntity {
  @ManyToOne(() => Venta)
  venta!: Venta;

  @ManyToOne(() => Usuario)
  usuario!: Usuario;

  @Property({ type: 'datetime' })
  fecha: Date & Opt = new Date();

  @Property({ length: 255 })
  motivo!: string;

  @Property({ type: MontoType })
  totalAnterior!: number;

  @Property({ type: MontoType })
  totalNuevo!: number;

  @Property({ type: 'json' })
  cambios!: CambioDeVenta[];
}
