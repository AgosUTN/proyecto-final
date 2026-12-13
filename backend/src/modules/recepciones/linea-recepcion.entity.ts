import { Entity, Enum, Index, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { LineaOrdenCompra } from '../ordenes-compra/linea-orden-compra.entity';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { RecepcionMercaderia } from './recepcion-mercaderia.entity';

/** Estado en el que llegó la mercadería de la línea (modelo de dominio, LINEA_RECEPCIÓN). */
export enum EstadoProducto {
  CONFORME = 'CONFORME',
  DANADO = 'DANADO',
  INCORRECTO = 'INCORRECTO',
}

/** Resolución de una incidencia de la recepción (RNS-REC-06). */
export enum ResolucionIncidencia {
  ACEPTADO = 'ACEPTADO',
  NOTA_CREDITO_PROVEEDOR = 'NOTA_CREDITO_PROVEEDOR',
  DEVOLUCION_AL_PROVEEDOR = 'DEVOLUCION_AL_PROVEEDOR',
  ESPERAR_REPOSICION = 'ESPERAR_REPOSICION',
}

/**
 * Ítem recibido en una recepción, en un estado (modelo de dominio, LINEA_RECEPCIÓN). Entidad débil de la recepción.
 * Las líneas de una misma línea de orden (o de una misma variante, sin orden) forman un ítem del remito, con una línea
 * por estado (RNS-REC-08). `diferencia`, el faltante y lo que consume se calculan en `recepciones.items.ts`.
 */
@Entity()
@Index({ properties: ['resolucion'] })
export class LineaRecepcion extends BaseEntity {
  @ManyToOne(() => RecepcionMercaderia, { deleteRule: 'cascade' })
  recepcion!: RecepcionMercaderia;

  @ManyToOne(() => ProductoVariante, { deleteRule: 'restrict' })
  variante!: ProductoVariante;

  /** Línea de orden que consume; nula en una recepción sin orden o en una variante que no figura en las órdenes. */
  @ManyToOne(() => LineaOrdenCompra, { nullable: true, deleteRule: 'restrict' })
  lineaOrden?: LineaOrdenCompra | null;

  /** Copia de la cantidad solicitada en la línea de orden; 0 sin línea de orden. */
  @Property({ type: 'integer' })
  cantidadSolicitada!: number;

  /** Cantidad que declara el remito para el ítem: solo la informa la línea principal (RNS-REC-08). */
  @Property({ type: 'integer' })
  cantidadRemito!: number;

  @Property({ type: 'integer' })
  cantidadRecibida!: number;

  @Enum({ items: () => EstadoProducto })
  estadoProducto!: EstadoProducto;

  /** Obligatoria en DAÑADO e INCORRECTO (RNS-REC-05 y RNS-REC-06). */
  @Property({ type: 'text', nullable: true })
  observacionesLinea?: string | null;

  /** Fecha en que el proveedor repone lo no recibido; solo con ESPERAR_REPOSICION. */
  @Property({ type: 'date', nullable: true })
  fechaEntregaComprometida?: string | null;

  /** Se registra una sola vez y no se edita. */
  @Enum({ items: () => ResolucionIncidencia, nullable: true })
  resolucion?: ResolucionIncidencia | null;

  @Property({ type: 'datetime', nullable: true })
  fechaResolucion?: Date | null;

  @Property({ type: 'text', nullable: true })
  observacionResolucion?: string | null;

  /** Quien registró la resolución (rol «Resolutor»). */
  @ManyToOne(() => Usuario, { nullable: true, deleteRule: 'restrict' })
  usuarioResolucion?: Usuario | null;
}
