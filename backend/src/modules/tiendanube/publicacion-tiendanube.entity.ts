import type { Opt } from "@mikro-orm/core";
import {
  Entity,
  Enum,
  ManyToOne,
  OneToOne,
  Property,
} from "@mikro-orm/decorators/legacy";
import { BaseEntity } from "../../shared/db/base.entity";
import { MontoType } from "../../shared/dinero";
import { Categoria } from "../categorias/categoria.entity";
import { Producto } from "../productos/producto.entity";
import { ProductoVariante } from "../productos/producto-variante.entity";
import { VarianteFoto } from "../productos/variante-foto.entity";

/** Estado de la publicación de un producto en Tiendanube. */
export enum EstadoPublicacion {
  /** El producto se agregó a la integración y todavía no se envió a Tiendanube. */
  SIN_ENVIAR = "SIN_ENVIAR",
  /** La publicación está en curso o se interrumpió antes de terminar. */
  PUBLICANDO = "PUBLICANDO",
  PUBLICADO = "PUBLICADO",
  /** El producto está publicado pero oculto en la tienda, porque se desactivó o se dio de baja en el sistema. */
  OCULTO = "OCULTO",
  /** Tiendanube rechazó la última solicitud o no respondió; `ultimoError` informa el motivo. */
  ERROR = "ERROR",
  /** El producto ya no existe en Tiendanube. */
  DESVINCULADO = "DESVINCULADO",
}

/**
 * Producto agregado a la integración con Tiendanube y su publicación (una por producto). Dato técnico de la integración, fuera del modelo de
 * dominio (decisiones de implementación, `PUBLICACION_TIENDANUBE`).
 */
@Entity()
export class PublicacionTiendanube extends BaseEntity {
  @OneToOne(() => Producto, {
    owner: true,
    unique: true,
    deleteRule: "cascade",
  })
  producto!: Producto;

  /** Identificador del producto en Tiendanube; `null` hasta que el alta se confirma. */
  @Property({ type: "string", length: 30, nullable: true })
  idExterno?: string | null;

  @Enum({ items: () => EstadoPublicacion })
  estado!: EstadoPublicacion;

  /** Motivo del último rechazo o de la última falla de Tiendanube. */
  @Property({ type: "text", nullable: true })
  ultimoError?: string | null;

  /** Dirección pública del producto en la tienda. */
  @Property({ type: "string", length: 500, nullable: true })
  url?: string | null;

  @Property({ type: "datetime", nullable: true })
  fechaSincronizacion?: Date | null;

  /** Huella de los datos enviados en la última sincronización: si no cambian, no se vuelven a enviar. */
  @Property({ type: "string", length: 64, nullable: true })
  huella?: string | null;

  /** Huella de los datos generales, las variantes y las fotos, sin el precio ni el stock. */
  @Property({ type: "string", length: 64, nullable: true })
  huellaCatalogo?: string | null;

  /** Precio propio en la tienda, en centavos; `null` publica el precio de venta vigente. */
  @Property({ type: MontoType, nullable: true })
  precioTienda?: number | null;

  /**
   * Momento del último cambio que falta enviar; `null` si la tienda está al día. Con milisegundos, para distinguir un
   * cambio que llega durante el envío.
   */
  @Property({ type: "datetime", length: 3, nullable: true })
  cambioPendiente?: Date | null;

  /** Envío pedido desde Integraciones: se realiza sin esperar la frecuencia ni la sincronización automática. */
  @Property({ type: "boolean", default: false })
  envioSolicitado: boolean & Opt = false;

  /** Intentos fallidos seguidos por falta de respuesta de Tiendanube. */
  @Property({ type: "integer", default: 0 })
  intentos: number & Opt = 0;

  /** Momento a partir del cual se reintenta el envío después de una falla de conexión. */
  @Property({ type: "datetime", nullable: true })
  proximoIntento?: Date | null;
}

/**
 * Variante publicada. Si la variante se elimina en el sistema, la fila queda sin variante hasta que la próxima
 * actualización la elimina también en Tiendanube.
 */
@Entity()
export class VarianteTiendanube extends BaseEntity {
  @ManyToOne(() => PublicacionTiendanube, { deleteRule: "cascade" })
  publicacion!: PublicacionTiendanube;

  @OneToOne(() => ProductoVariante, {
    owner: true,
    unique: true,
    nullable: true,
    deleteRule: "set null",
  })
  variante!: ProductoVariante | null;

  @Property({ length: 30 })
  idExterno!: string;
}

/**
 * Foto publicada. Si la foto se elimina en el sistema, la fila queda sin foto hasta que la próxima actualización la
 * elimina también en Tiendanube.
 */
@Entity()
export class FotoTiendanube extends BaseEntity {
  @ManyToOne(() => PublicacionTiendanube, { deleteRule: "cascade" })
  publicacion!: PublicacionTiendanube;

  @OneToOne(() => VarianteFoto, {
    owner: true,
    unique: true,
    nullable: true,
    deleteRule: "set null",
  })
  foto!: VarianteFoto | null;

  @Property({ length: 30 })
  idExterno!: string;

  /** Posición con la que se subió, desde 1. */
  @Property({ type: "integer" })
  posicion!: number;
}

/** Categoría creada en Tiendanube para una categoría del sistema. */
@Entity()
export class CategoriaTiendanube extends BaseEntity {
  @OneToOne(() => Categoria, {
    owner: true,
    unique: true,
    deleteRule: "cascade",
  })
  categoria!: Categoria;

  @Property({ length: 30 })
  idExterno!: string;
}
