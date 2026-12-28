import { Entity, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../../shared/db/base.entity';
import { MontoType } from '../../shared/dinero';
import { LineaOrdenCompra } from '../ordenes-compra/linea-orden-compra.entity';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { LineaRecepcion } from '../recepciones/linea-recepcion.entity';
import { ComprobanteProveedor } from './comprobante-proveedor.entity';

/**
 * Ítem de una factura o de una nota de crédito de un proveedor (modelo de dominio, LINEA_COMPROBANTE_PROVEEDOR). Entidad
 * débil del comprobante. Lo cubierto por los remitos y lo acreditado se calculan en `comprobantes-proveedor.grupos.ts`.
 */
@Entity()
export class LineaComprobanteProveedor extends BaseEntity {
  @ManyToOne(() => ComprobanteProveedor, { deleteRule: 'cascade' })
  comprobante!: ComprobanteProveedor;

  @ManyToOne(() => ProductoVariante, { deleteRule: 'restrict' })
  variante!: ProductoVariante;

  /** Línea de orden que factura; nula sin orden o en una variante que no figura en ella. */
  @ManyToOne(() => LineaOrdenCompra, { nullable: true, deleteRule: 'restrict' })
  lineaOrden?: LineaOrdenCompra | null;

  /**
   * Incidencia de un remito que cubre una línea de nota de crédito (resolución NOTA_CREDITO_PROVEEDOR). Esa línea no
   * cuenta para la imputación. Nula en las facturas.
   */
  @ManyToOne(() => LineaRecepcion, { nullable: true, deleteRule: 'restrict' })
  lineaRecepcion?: LineaRecepcion | null;

  /** Mayor que 0 en una factura; 0 en una línea de nota de crédito que ajusta solo el importe. */
  @Property({ type: 'integer' })
  cantidad!: number;

  /** Neto de IVA, en centavos. */
  @Property({ type: MontoType })
  precioUnitario!: number;

  /** Cantidad por precio unitario, o el importe de una línea con cantidad 0, en centavos. */
  @Property({ type: MontoType })
  subtotal!: number;
}
