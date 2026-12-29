/**
 * Integración con la tienda online en Tiendanube (convenciones, sección 7.12). Los tipos de este archivo son los datos
 * que el sistema intercambia con la tienda, independientes del formato de la API. Los importes viajan como texto con
 * dos decimales y punto (`"14900.00"`), y los identificadores que asigna Tiendanube, como texto.
 */

/**
 * Aplicación del negocio en el portal de socios de Tiendanube, configurada en Integraciones: su identificador, su clave
 * secreta y la identificación que exige la API (`Nombre (correo@empresa.com)`).
 */
export interface AplicacionTienda {
  appId: string;
  secreto: string;
  userAgent: string;
}

/** Credencial para operar sobre una tienda: su identificador, el token que otorgó la autorización y la aplicación. */
export interface AccesoTienda {
  tiendaId: string;
  token: string;
  userAgent: string;
}

/** Categoría tal como figura en la tienda. */
export interface CategoriaTienda {
  id: string;
  nombre: string;
  /** Texto plano, sin HTML. */
  descripcion: string;
  padreId: string | null;
}

/** Resultado de canjear el código de autorización de la tienda. */
export interface Autorizacion {
  tiendaId: string;
  token: string;
  /** Permisos otorgados a la aplicación, separados por comas: `write_products,read_locations`. */
  permisos: string;
}

/** Datos de la tienda vinculada. */
export interface DatosTienda {
  nombre: string;
  /** Dirección pública de la tienda, sin barra final: `https://bazar.mitiendanube.com`. */
  url: string | null;
  /** Ubicación de inventario donde se informa el stock, si la tienda trabaja con varias; `null` si no. */
  ubicacionId: string | null;
}

/** Datos de una variante para publicarla o actualizarla. */
export interface VarianteTienda {
  sku: string;
  /** Valores de los atributos del producto, en el mismo orden. */
  valores: string[];
  /** Precio con impuestos incluidos: `"14900.00"`. */
  precio: string;
  /** Precio con el descuento vigente, o `null` si no hay uno. */
  precioPromocional: string | null;
  stock: number;
  /** En kilogramos: `"0.350"`. */
  peso: string | null;
  /** En centímetros. */
  alto: string | null;
  ancho: string | null;
  profundidad: string | null;
}

/** Datos generales de un producto: los que no dependen de sus variantes ni de sus fotos. */
export interface DatosProductoTienda {
  nombre: string;
  /** HTML. */
  descripcion: string;
  /** Nombres de los atributos, en el orden de los valores de cada variante (hasta tres). */
  atributos: string[];
  categoriaId: string | null;
  visible: boolean;
}

/** Producto completo para darlo de alta, con sus variantes. Las fotos se suben después, una por una. */
export interface ProductoTienda extends DatosProductoTienda {
  variantes: VarianteTienda[];
}

/** Producto de la tienda con el precio y el stock de cada variante, para verificarla. */
export interface ProductoEnTienda {
  id: string;
  nombre: string;
  variantes: {
    id: string;
    sku: string | null;
    precio: string | null;
    precioPromocional: string | null;
    stock: number | null;
  }[];
}

/** Variante tal como figura en la tienda. */
export interface VarianteRegistrada {
  id: string;
  sku: string | null;
  valores: string[];
}

/** Producto creado: su identificador y el de cada variante. */
export interface ProductoRegistrado {
  id: string;
  variantes: VarianteRegistrada[];
  /** Dirección pública del producto en la tienda, si Tiendanube la informa. */
  url: string | null;
}

/** Actualización de una variante existente: sus datos y, si corresponde, la foto con la que se muestra. */
export interface ActualizacionVariante extends VarianteTienda {
  id: string;
  imagenId: string | null;
}

/** Foto para subir a un producto. */
export interface ImagenTienda {
  nombreArchivo: string;
  contenido: Buffer;
  /** Desde 1; la 1 es la foto principal del producto. */
  posicion: number;
}

/** Estado del pago de una compra de la tienda, a partir del `payment_status` de Tiendanube. */
export type EstadoPagoTienda = "PENDIENTE" | "PAGADA" | "ANULADA";

/** Línea de una compra de la tienda. */
export interface LineaCompraEnTienda {
  /** Identificador de la variante en Tiendanube; `null` si la línea no corresponde a una variante. */
  varianteId: string | null;
  nombre: string;
  sku: string | null;
  /** Precio por unidad que se cobró, con el IVA incluido: `"14900.00"`. */
  precio: string;
  cantidad: number;
}

/** Dirección de entrega de una compra, tal como la informa Tiendanube. */
export interface DireccionCompraEnTienda {
  nombre: string | null;
  telefono: string | null;
  calle: string | null;
  numero: string | null;
  piso: string | null;
  codigoPostal: string | null;
  localidad: string | null;
  provincia: string | null;
}

/** Compra realizada en la tienda (orden de Tiendanube). Los importes, como texto con dos decimales. */
export interface CompraEnTienda {
  id: string;
  numero: string;
  /** La compra se canceló en Tiendanube. */
  cancelada: boolean;
  estadoPago: EstadoPagoTienda;
  fechaCreacion: Date;
  fechaActualizacion: Date;
  fechaPago: Date | null;
  fechaCancelacion: Date | null;
  total: string;
  /** Envío que pagó el comprador. */
  envio: string;
  /** Medio de pago (`payment_details.method`): `credit_card`, `debit_card`, `wire_transfer`, `cash`… */
  metodoPago: string | null;
  /** Nombre del medio de pago o de la plataforma de pago (`gateway_name`). */
  nombreMedioPago: string | null;
  comprador: {
    nombre: string;
    /** DNI o CUIT, sin separadores; `null` si no lo informó. */
    documento: string | null;
    razonSocial: string | null;
  };
  /** La compra se retira en el local. */
  retiro: boolean;
  direccion: DireccionCompraEnTienda | null;
  lineas: LineaCompraEnTienda[];
}

/**
 * Aviso sobre la entrega de una compra que se informa a Tiendanube (decisiones de implementación, `ENVIO_TIENDANUBE`).
 * Los avisos de estado cambian el de las órdenes de envío de la compra; los demás se informan como eventos de
 * seguimiento de la compra despachada.
 */
export type TipoAvisoTienda =
  | "PREPARADO"
  | "DESPACHADO"
  | "SEGUIMIENTO"
  | "NO_ENTREGADO"
  | "REINTENTO"
  | "ENTREGADO"
  | "LISTO_PARA_RETIRAR"
  | "RETIRADO";

export interface AvisoTienda {
  tipo: TipoAvisoTienda;
  /** Código de seguimiento del operador, en el despacho y en su corrección. */
  codigoSeguimiento: string | null;
  /** Cuándo ocurrió en el sistema. */
  fecha: Date;
}

/** Estado de las órdenes de envío de una compra en Tiendanube. */
export type EstadoEnvioTienda =
  | "UNPACKED"
  | "IN_PREPARATION"
  | "PACKED"
  | "DISPATCHED"
  | "READY_FOR_PICKUP"
  | "DELIVERED";

/** Orden de los estados de una orden de envío: Tiendanube solo admite avanzar o repetir el actual. */
const RANGO_ENVIO: Record<EstadoEnvioTienda, number> = {
  UNPACKED: 0,
  IN_PREPARATION: 1,
  PACKED: 2,
  DISPATCHED: 3,
  READY_FOR_PICKUP: 3,
  DELIVERED: 4,
};

/** Estado de la orden de envío que informa cada aviso de estado. */
const ESTADO_DEL_AVISO: Partial<Record<TipoAvisoTienda, EstadoEnvioTienda>> = {
  PREPARADO: "PACKED",
  DESPACHADO: "DISPATCHED",
  SEGUIMIENTO: "DISPATCHED",
  LISTO_PARA_RETIRAR: "READY_FOR_PICKUP",
  RETIRADO: "DELIVERED",
};

/** Evento de seguimiento que informa cada uno de los demás avisos. */
const EVENTO_DEL_AVISO: Partial<Record<TipoAvisoTienda, string>> = {
  NO_ENTREGADO: "delivery_attempt_failed",
  REINTENTO: "in_transit",
  ENTREGADO: "delivered",
};

/** Estado de una orden de envío leído de Tiendanube; uno desconocido se trata como sin empaquetar. */
export function estadoEnvioLeido(valor: unknown): EstadoEnvioTienda {
  const estado = String(valor ?? "").toUpperCase();
  return estado in RANGO_ENVIO ? (estado as EstadoEnvioTienda) : "UNPACKED";
}

/**
 * Lo que corresponde hacer con una orden de envío en el estado `actual` para informar el aviso: cambiar su estado,
 * cargar un evento de seguimiento (despachándola antes, si todavía no lo está) o nada, si Tiendanube ya la tiene en un
 * estado posterior. El despacho y su corrección repiten el estado DISPATCHED para enviar el código de seguimiento.
 */
export function pasoDelAviso(
  tipo: TipoAvisoTienda,
  actual: EstadoEnvioTienda,
):
  | { estado: EstadoEnvioTienda }
  | { evento: string; despachar: boolean }
  | null {
  if (actual === "DELIVERED") return null;
  const estado = ESTADO_DEL_AVISO[tipo];
  if (estado) {
    const repite = estado === "DISPATCHED" && actual === "DISPATCHED";
    return RANGO_ENVIO[estado] > RANGO_ENVIO[actual] || repite
      ? { estado }
      : null;
  }
  return {
    evento: EVENTO_DEL_AVISO[tipo] as string,
    despachar: actual !== "DISPATCHED",
  };
}

/**
 * Operaciones sobre la tienda online. Cada implementación resuelve con la respuesta de Tiendanube y, si no la obtiene o
 * Tiendanube rechaza la solicitud, lanza `TiendanubeNoDisponible` o `TiendanubeRechazo`.
 */
export interface TiendaOnline {
  /** Dirección de Tiendanube donde la tienda autoriza a la aplicación. `state` vuelve sin cambios en el retorno. */
  direccionAutorizacion(appId: string, state: string): string;
  /** Canjea el código de autorización por la credencial de la tienda. */
  autorizar(
    aplicacion: AplicacionTienda,
    codigo: string,
  ): Promise<Autorizacion>;
  datosTienda(acceso: AccesoTienda): Promise<DatosTienda>;

  /** Identificador del producto que tiene una variante con ese SKU, o `null` si no hay ninguno. */
  buscarPorSku(acceso: AccesoTienda, sku: string): Promise<string | null>;
  crearProducto(
    acceso: AccesoTienda,
    producto: ProductoTienda,
    ubicacionId: string | null,
  ): Promise<ProductoRegistrado>;
  actualizarProducto(
    acceso: AccesoTienda,
    productoId: string,
    datos: DatosProductoTienda,
  ): Promise<void>;
  /** Cambia solo la visibilidad del producto en la tienda. */
  cambiarVisibilidad(
    acceso: AccesoTienda,
    productoId: string,
    visible: boolean,
  ): Promise<void>;
  eliminarProducto(acceso: AccesoTienda, productoId: string): Promise<void>;

  listarVariantes(
    acceso: AccesoTienda,
    productoId: string,
  ): Promise<VarianteRegistrada[]>;
  crearVariante(
    acceso: AccesoTienda,
    productoId: string,
    variante: VarianteTienda,
    ubicacionId: string | null,
  ): Promise<VarianteRegistrada>;
  /** Actualiza variantes existentes, sin agregar ni quitar ninguna. */
  actualizarVariantes(
    acceso: AccesoTienda,
    productoId: string,
    variantes: ActualizacionVariante[],
    ubicacionId: string | null,
  ): Promise<void>;
  eliminarVariante(
    acceso: AccesoTienda,
    productoId: string,
    varianteId: string,
  ): Promise<void>;

  /** Sube una foto al producto y resuelve con su identificador. */
  subirImagen(
    acceso: AccesoTienda,
    productoId: string,
    imagen: ImagenTienda,
  ): Promise<string>;
  eliminarImagen(
    acceso: AccesoTienda,
    productoId: string,
    imagenId: string,
  ): Promise<void>;

  /** Crea una categoría, como subcategoría de `padreId` o en la raíz, y resuelve con su identificador. */
  crearCategoria(
    acceso: AccesoTienda,
    nombre: string,
    padreId: string | null,
  ): Promise<string>;
  /** Todas las categorías de la tienda. */
  listarCategorias(acceso: AccesoTienda): Promise<CategoriaTienda[]>;
  /** Todos los productos de la tienda, con el precio y el stock de sus variantes (`null`: stock ilimitado). */
  listarProductos(acceso: AccesoTienda): Promise<ProductoEnTienda[]>;

  /** Compras modificadas desde `desde` (inclusive), de la más antigua a la más reciente. Requiere `read_orders`. */
  listarCompras(acceso: AccesoTienda, desde: Date): Promise<CompraEnTienda[]>;
  /** Una compra, o `null` si no existe. */
  obtenerCompra(acceso: AccesoTienda, id: string): Promise<CompraEnTienda | null>;
  /**
   * Informa un aviso de la entrega en todas las órdenes de envío de la compra y resuelve con el estado en que quedaron.
   * No vuelve atrás una orden que Tiendanube ya tiene en un estado posterior. Requiere `write_fulfillment_orders`.
   */
  informarEnvio(
    acceso: AccesoTienda,
    compraId: string,
    aviso: AvisoTienda,
  ): Promise<EstadoEnvioTienda | null>;
}

/** Tiendanube no respondió: caída, tiempo de espera agotado, límite de solicitudes o error interno del servicio. */
export class TiendanubeNoDisponible extends Error {
  constructor(mensaje: string, opciones?: ErrorOptions) {
    super(mensaje, opciones);
    this.name = "TiendanubeNoDisponible";
  }
}

/**
 * Motivo de un rechazo de Tiendanube en texto. Tiendanube responde los errores en JSON: con `description` o `message`,
 * o con los mensajes de cada campo (`{"price":["is invalid"]}` → `price: is invalid`). Otro texto queda igual.
 */
export function motivoLegible(texto: string): string {
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return texto;
  }
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo))
    return texto;
  const datos = cuerpo as Record<string, unknown>;
  if (typeof datos["description"] === "string" && datos["description"])
    return datos["description"];
  if (typeof datos["message"] === "string" && datos["message"])
    return datos["message"];
  const campos = Object.entries(datos).flatMap(([campo, valor]) => {
    const mensajes = (Array.isArray(valor) ? valor : [valor]).filter(
      (m): m is string => typeof m === "string",
    );
    return mensajes.length ? [`${campo}: ${mensajes.join(", ")}`] : [];
  });
  return campos.length ? campos.join("; ") : texto;
}

/** Tiendanube respondió y rechazó la solicitud: datos inválidos, credencial revocada o registro inexistente. */
export class TiendanubeRechazo extends Error {
  /** Lo que informó Tiendanube, en texto (`motivoLegible`). */
  readonly detalle: string;

  /**
   * @param status status HTTP de la respuesta: 401 credencial inválida, 404 registro inexistente, 422 datos inválidos.
   * @param respuesta lo que respondió Tiendanube.
   */
  constructor(
    readonly status: number,
    respuesta: string,
  ) {
    const detalle = motivoLegible(respuesta);
    super(`Tiendanube rechazó la solicitud (${status}): ${detalle}`);
    this.name = "TiendanubeRechazo";
    this.detalle = detalle;
  }
}
