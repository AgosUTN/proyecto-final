import { env } from "../../config/env";
import {
  TiendanubeNoDisponible,
  TiendanubeRechazo,
  estadoEnvioLeido,
  pasoDelAviso,
  type AccesoTienda,
  type CompraEnTienda,
  type DireccionCompraEnTienda,
  type EstadoEnvioTienda,
  type DatosProductoTienda,
  type EstadoPagoTienda,
  type TiendaOnline,
  type VarianteRegistrada,
  type VarianteTienda,
} from "./tiendanube";

/** Espera máxima de cada solicitud. */
const ESPERA_MAXIMA_MS = 15_000;
/** Intentos por solicitud ante un límite de solicitudes (429) o un error interno de Tiendanube (5xx). */
const INTENTOS = 4;
/** Espera máxima entre dos intentos, aunque Tiendanube informe una mayor. */
const PAUSA_MAXIMA_MS = 10_000;
/** Largo máximo del motivo de un rechazo que se conserva. */
const LARGO_DETALLE = 1000;
const POR_PAGINA = 200;

const URL_API = "https://api.tiendanube.com";
const URL_AUTORIZACION = "https://www.tiendanube.com/apps";

type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Json = Record<string, unknown>;

/** Texto multilenguaje de Tiendanube, en el idioma del negocio. */
function texto(valor: string): { es: string } {
  return { es: valor };
}

/** Primer texto de un valor multilenguaje (`{ es, pt, en }`) o el texto mismo. */
function leerTexto(valor: unknown): string {
  if (typeof valor === "string") return valor;
  if (valor && typeof valor === "object") {
    const textos = valor as Record<string, unknown>;
    const elegido =
      textos.es ?? Object.values(textos).find((t) => typeof t === "string");
    if (typeof elegido === "string") return elegido;
  }
  return "";
}

/** Texto de un HTML de Tiendanube, sin etiquetas ni espacios repetidos. */
function textoPlano(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function id(valor: unknown): string {
  if (typeof valor !== "number" && typeof valor !== "string") {
    throw new TiendanubeNoDisponible(
      "Tiendanube respondió sin el identificador del registro.",
    );
  }
  return String(valor);
}

function pausa(ms: number): Promise<void> {
  return new Promise((resolver) => setTimeout(resolver, ms));
}

/** Milisegundos que informa `x-rate-limit-reset`, acotados a la espera máxima. */
function esperaInformada(respuesta: Response, porDefecto: number): number {
  const informada = Number(respuesta.headers.get("x-rate-limit-reset"));
  return Math.min(
    Number.isFinite(informada) && informada > 0 ? informada : porDefecto,
    PAUSA_MAXIMA_MS,
  );
}

/** Dirección de la página siguiente según el header `Link`, o `null` si es la última. */
function paginaSiguiente(respuesta: Response): string | null {
  const enlaces = respuesta.headers.get("link");
  const siguiente = enlaces
    ?.split(",")
    .find((enlace) => /rel="?next"?/.test(enlace));
  return siguiente?.match(/<([^>]+)>/)?.[1] ?? null;
}

interface Solicitud {
  metodo: Metodo;
  url: string;
  userAgent: string;
  token?: string;
  cuerpo?: unknown;
}

/**
 * Envía una solicitud a Tiendanube. Ante un límite de solicitudes espera lo que informa Tiendanube y reintenta; ante
 * un error interno o una falla de la conexión, reintenta con una espera creciente. Resuelve con la respuesta de un
 * status 2xx o 404; lanza `TiendanubeRechazo` con cualquier otro 4xx y `TiendanubeNoDisponible` si no obtiene respuesta.
 */
async function enviar({
  metodo,
  url,
  userAgent,
  token,
  cuerpo,
}: Solicitud): Promise<Response> {
  const headers: Record<string, string> = {
    "User-Agent": userAgent,
    Accept: "application/json",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    // La versión anterior de la API identifica la credencial con este header
    if (env.TIENDANUBE_API_VERSION === "v1")
      headers.Authentication = `bearer ${token}`;
  }
  if (cuerpo !== undefined)
    headers["Content-Type"] = "application/json; charset=utf-8";

  let ultimoError: unknown;
  for (let intento = 1; intento <= INTENTOS; intento++) {
    let respuesta: Response;
    try {
      respuesta = await fetch(url, {
        method: metodo,
        headers,
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
      });
    } catch (error) {
      ultimoError = error;
      if (intento < INTENTOS) await pausa(500 * intento);
      continue;
    }

    if (respuesta.status === 429 || respuesta.status >= 500) {
      ultimoError = new Error(`Tiendanube respondió ${respuesta.status}.`);
      if (intento < INTENTOS)
        await pausa(
          respuesta.status === 429
            ? esperaInformada(respuesta, 1000)
            : 1000 * intento,
        );
      continue;
    }
    if (respuesta.ok || respuesta.status === 404) {
      // Con el balde casi vacío, se espera a que se libere antes de la próxima solicitud
      if (
        Number(respuesta.headers.get("x-rate-limit-remaining")) <= 1 &&
        respuesta.headers.has("x-rate-limit-remaining")
      ) {
        await pausa(Math.min(esperaInformada(respuesta, 500), 1000));
      }
      return respuesta;
    }
    const detalle = (await respuesta.text().catch(() => "")).slice(
      0,
      LARGO_DETALLE,
    );
    throw new TiendanubeRechazo(
      respuesta.status,
      detalle || respuesta.statusText,
    );
  }
  throw new TiendanubeNoDisponible("Tiendanube no respondió la solicitud.", {
    cause: ultimoError,
  });
}

async function leerJson<T>(respuesta: Response): Promise<T> {
  try {
    return (await respuesta.json()) as T;
  } catch (error) {
    throw new TiendanubeNoDisponible(
      "Tiendanube respondió con un formato que no se reconoce.",
      { cause: error },
    );
  }
}

function urlTienda(acceso: AccesoTienda, ruta: string): string {
  return `${URL_API}/${env.TIENDANUBE_API_VERSION}/${acceso.tiendaId}/${ruta}`;
}

/** Solicitud a la API de la tienda. Un 404 se informa como rechazo, salvo que se indique lo contrario. */
async function api<T>(
  acceso: AccesoTienda,
  metodo: Metodo,
  ruta: string,
  cuerpo?: unknown,
): Promise<T> {
  const respuesta = await enviar({
    metodo,
    url: urlTienda(acceso, ruta),
    token: acceso.token,
    userAgent: acceso.userAgent,
    cuerpo,
  });
  if (respuesta.status === 404) {
    throw new TiendanubeRechazo(
      404,
      (await respuesta.text().catch(() => "")).slice(0, LARGO_DETALLE) ||
        "Not found",
    );
  }
  if (metodo === "DELETE") return {} as T;
  return leerJson<T>(respuesta);
}

/** Todas las páginas de un listado, de a 200 elementos, siguiendo el header `Link`. */
async function listar<T>(acceso: AccesoTienda, ruta: string): Promise<T[]> {
  const elementos: T[] = [];
  let url: string | null =
    `${urlTienda(acceso, ruta)}${ruta.includes("?") ? "&" : "?"}per_page=${POR_PAGINA}`;
  while (url) {
    const respuesta: Response = await enviar({
      metodo: "GET",
      url,
      token: acceso.token,
      userAgent: acceso.userAgent,
    });
    if (respuesta.status === 404) break;
    elementos.push(...(await leerJson<T[]>(respuesta)));
    url = paginaSiguiente(respuesta);
  }
  return elementos;
}

/** Stock de una variante: por ubicación si la tienda trabaja con varias, o en la única que tiene. */
function nivelesDeStock(stock: number, ubicacionId: string | null) {
  return [{ stock, ...(ubicacionId ? { location_id: ubicacionId } : {}) }];
}

function cuerpoVariante(
  variante: VarianteTienda,
  ubicacionId: string | null,
): Json {
  return {
    sku: variante.sku,
    values: variante.valores.map(texto),
    price: variante.precio,
    promotional_price: variante.precioPromocional,
    inventory_levels: nivelesDeStock(variante.stock, ubicacionId),
    weight: variante.peso,
    height: variante.alto,
    width: variante.ancho,
    depth: variante.profundidad,
  };
}

/** Parámetro que agrega a cada orden sus envíos: la forma de entrega y, en el detalle, su costo. */
const CON_ENVIOS = "aggregates=fulfillment_orders";

/** Importe que informa Tiendanube (`"14900.00"` o un número), normalizado con dos decimales; `null` si no tiene. */
function importeLeido(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero.toFixed(2) : null;
}

/** Fecha de Tiendanube (`2026-12-06T11:05:00+0000`), o `null` si no tiene una válida. */
function fechaLeida(valor: unknown): Date | null {
  if (typeof valor !== "string" || !valor) return null;
  const fecha = new Date(valor.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/** Texto no vacío de un campo de la orden, sin espacios sobrantes; `null` si no tiene. */
function textoLeido(valor: unknown): string | null {
  if (typeof valor === "number") return String(valor);
  const leido = leerTexto(valor).trim();
  return leido || null;
}

/** Estado del pago según `payment_status`: lo reintegrado, anulado o abandonado deja la compra sin efecto. */
function estadoPago(valor: unknown): EstadoPagoTienda {
  if (valor === "paid" || valor === "partially_refunded") return "PAGADA";
  if (valor === "voided" || valor === "refunded" || valor === "abandoned")
    return "ANULADA";
  return "PENDIENTE";
}

/** Importe de la orden en centavos; 0 si no lo informa. */
function centavosLeidos(valor: unknown): number {
  return Math.round(Number(importeLeido(valor) ?? 0) * 100);
}

/** Envíos de la orden (`fulfillments`). Sin el agregado `fulfillment_orders`, la API solo informa sus identificadores. */
function enviosDe(orden: Json): Json[] {
  const envios = Array.isArray(orden.fulfillments) ? orden.fulfillments : [];
  return envios.flatMap((envio: Json | string) =>
    typeof envio === "object" && envio?.shipping
      ? [envio.shipping as Json]
      : [],
  );
}

/**
 * Envío que pagó el comprador. La orden no lo informa como un importe propio. Su detalle trae el costo de cada envío; el
 * listado, no, y se obtiene de los demás importes: total = subtotal − descuentos + envío.
 */
function envioPagado(orden: Json): string {
  const total = centavosLeidos(orden.total);
  const subtotal = centavosLeidos(orden.subtotal);
  const costos = enviosDe(orden).map(
    (envio) => (envio.consumer_cost as Json | null | undefined)?.value,
  );
  if (costos.length > 0 && costos.every((costo) => importeLeido(costo) !== null)) {
    const informado = costos.reduce<number>(
      (suma, costo) => suma + centavosLeidos(costo),
      0,
    );
    const productos = total - informado;
    if (productos >= 0 && productos <= subtotal)
      return (informado / 100).toFixed(2);
  }
  const deducido = total - subtotal + centavosLeidos(orden.discount);
  return (Math.max(0, deducido) / 100).toFixed(2);
}

/** Si el envío va a un punto de retiro de un transportista, como la sucursal de un correo. */
function vaAPuntoDeRetiro(envio: Json): boolean {
  return (
    envio.type === "pickup" &&
    (envio.extras as Json | undefined)?.shippable === true
  );
}

/**
 * Dirección de entrega de la orden. Si el comprador retira en el punto de un transportista, es la de ese punto, que solo
 * informa el detalle de la orden; el destinatario es siempre el de la compra.
 */
function direccionDe(orden: Json): DireccionCompraEnTienda | null {
  const propia = (orden.shipping_address ?? null) as Json | null;
  const punto = enviosDe(orden)
    .filter(vaAPuntoDeRetiro)
    .map((envio) => (envio.pickup_details as Json | null | undefined)?.address)
    .find((direccion) => textoLeido((direccion as Json | undefined)?.street)) as
    | Json
    | undefined;
  if (!propia && !punto) return null;
  const destinatario = {
    nombre: textoLeido(propia?.name),
    telefono: textoLeido(propia?.phone),
  };
  if (punto) {
    return {
      ...destinatario,
      calle: textoLeido(punto.street),
      numero: textoLeido(punto.number),
      piso: textoLeido(punto.floor),
      codigoPostal: textoLeido(punto.zipcode),
      localidad: textoLeido(punto.city) ?? textoLeido(punto.locality),
      provincia: textoLeido((punto.province as Json | undefined)?.name),
    };
  }
  return {
    ...destinatario,
    calle: textoLeido(propia?.address),
    numero: textoLeido(propia?.number),
    piso: textoLeido(propia?.floor),
    codigoPostal: textoLeido(propia?.zipcode),
    localidad: textoLeido(propia?.city) ?? textoLeido(propia?.locality),
    provincia: textoLeido(propia?.province),
  };
}

/** Si la compra se entrega en el local: ninguno de sus envíos sale hacia el comprador ni hacia un punto de retiro. */
function seRetira(orden: Json): boolean {
  const envios = enviosDe(orden);
  return (
    envios.length > 0 &&
    envios.every(
      (envio) =>
        envio.type === "non-shippable" ||
        (envio.type === "pickup" && !vaAPuntoDeRetiro(envio)),
    )
  );
}

/**
 * Si hace falta el detalle de la orden, que el listado no trae completo: un cupón o una promoción pueden descontar del
 * envío, cuyo costo informa el detalle, igual que la dirección de un punto de retiro.
 */
function requiereDetalle(orden: Json): boolean {
  const promocion = orden.promotional_discount as Json | null | undefined;
  return (
    centavosLeidos(orden.discount_coupon) > 0 ||
    centavosLeidos(promocion?.total_discount_amount) > 0 ||
    enviosDe(orden).some(vaAPuntoDeRetiro)
  );
}

/** Orden con el detalle de sus envíos, o `null` si no existe. */
async function leerOrden(acceso: AccesoTienda, ordenId: string): Promise<Json | null> {
  const respuesta = await enviar({
    metodo: "GET",
    url: urlTienda(acceso, `orders/${ordenId}?${CON_ENVIOS}`),
    token: acceso.token,
    userAgent: acceso.userAgent,
  });
  return respuesta.status === 404 ? null : leerJson<Json>(respuesta);
}

/** Compra de la tienda a partir de una orden de la API. */
function compraLeida(orden: Json): CompraEnTienda {
  const detalles = (orden.payment_details ?? {}) as Json;
  const productos = Array.isArray(orden.products)
    ? (orden.products as Json[])
    : [];
  const creada = fechaLeida(orden.created_at) ?? new Date();
  const documento = textoLeido(
    orden.contact_identification ?? orden.billing_document,
  )?.replace(/\D/g, "");
  return {
    id: id(orden.id),
    numero: textoLeido(orden.number) ?? id(orden.id),
    cancelada: orden.status === "cancelled" || !!orden.cancelled_at,
    estadoPago: estadoPago(orden.payment_status),
    fechaCreacion: creada,
    fechaActualizacion: fechaLeida(orden.updated_at) ?? creada,
    fechaPago: fechaLeida(orden.paid_at),
    fechaCancelacion: fechaLeida(orden.cancelled_at),
    total: importeLeido(orden.total) ?? "0.00",
    envio: envioPagado(orden),
    metodoPago: textoLeido(detalles.method),
    nombreMedioPago: textoLeido(orden.gateway_name ?? orden.gateway),
    comprador: {
      nombre:
        textoLeido(orden.contact_name) ??
        textoLeido(orden.billing_name) ??
        textoLeido((orden.customer as Json | undefined)?.name) ??
        "",
      documento: documento || null,
      razonSocial: textoLeido(orden.billing_business_name),
    },
    retiro: seRetira(orden),
    direccion: direccionDe(orden),
    lineas: productos.map((producto) => ({
      varianteId:
        producto.variant_id === null || producto.variant_id === undefined
          ? null
          : id(producto.variant_id),
      nombre: textoLeido(producto.name) ?? "",
      sku: textoLeido(producto.sku),
      precio: importeLeido(producto.price) ?? "0.00",
      cantidad: Number(producto.quantity) || 0,
    })),
  };
}

function cuerpoDatos(datos: DatosProductoTienda): Json {
  return {
    name: texto(datos.nombre),
    description: texto(datos.descripcion),
    attributes: datos.atributos.map(texto),
    categories: datos.categoriaId ? [Number(datos.categoriaId)] : [],
    published: datos.visible,
    requires_shipping: true,
  };
}

interface VarianteApi {
  id: unknown;
  sku?: string | null;
  values?: unknown[];
}

function varianteRegistrada(variante: VarianteApi): VarianteRegistrada {
  return {
    id: id(variante.id),
    sku: variante.sku ?? null,
    valores: (variante.values ?? []).map(leerTexto),
  };
}

/**
 * Cliente de la API de Tiendanube (`SERVICIO_TIENDANUBE=api`), con la versión de `TIENDANUBE_API_VERSION`. Las fotos se
 * suben con su contenido, porque las del sistema no tienen una dirección pública.
 */
export const tiendanubeApi: TiendaOnline = {
  direccionAutorizacion(appId, state) {
    return `${URL_AUTORIZACION}/${encodeURIComponent(appId)}/authorize?state=${encodeURIComponent(state)}`;
  },

  async autorizar(aplicacion, codigo) {
    const respuesta = await enviar({
      metodo: "POST",
      url: `${URL_AUTORIZACION}/authorize/token`,
      userAgent: aplicacion.userAgent,
      cuerpo: {
        client_id: aplicacion.appId,
        client_secret: aplicacion.secreto,
        grant_type: "authorization_code",
        code: codigo,
      },
    });
    const datos = await leerJson<Json>(respuesta);
    const token = datos.access_token;
    const tiendaId = datos.user_id ?? datos.store_id;
    if (typeof token !== "string" || tiendaId === undefined) {
      const motivo =
        leerTexto(datos.error_description) ||
        leerTexto(datos.error) ||
        "Autorización rechazada.";
      throw new TiendanubeRechazo(respuesta.status === 404 ? 404 : 400, motivo);
    }
    return {
      token,
      tiendaId: id(tiendaId),
      permisos: typeof datos.scope === "string" ? datos.scope : "",
    };
  },

  async datosTienda(acceso) {
    const tienda = await api<Json>(acceso, "GET", "store");
    let ubicacionId: string | null = null;
    try {
      const ubicaciones = await listar<{ id: unknown; is_default?: boolean }>(
        acceso,
        "locations",
      );
      if (ubicaciones.length > 1)
        ubicacionId = id(
          (ubicaciones.find((u) => u.is_default) ?? ubicaciones[0])!.id,
        );
    } catch (error) {
      // Sin el permiso de ubicaciones, el stock se informa en la única ubicación de la tienda
      if (!(error instanceof TiendanubeRechazo)) throw error;
    }
    const url =
      typeof tienda.url_with_protocol === "string"
        ? tienda.url_with_protocol.replace(/\/$/, "")
        : null;
    return {
      nombre: leerTexto(tienda.name) || `Tienda ${acceso.tiendaId}`,
      url,
      ubicacionId,
    };
  },

  async buscarPorSku(acceso, sku) {
    const respuesta = await enviar({
      metodo: "GET",
      url: urlTienda(acceso, `products/sku/${encodeURIComponent(sku)}`),
      token: acceso.token,
      userAgent: acceso.userAgent,
    });
    if (respuesta.status === 404) return null;
    return id((await leerJson<Json>(respuesta)).id);
  },

  async crearProducto(acceso, producto, ubicacionId) {
    const creado = await api<{
      id: unknown;
      variants?: VarianteApi[];
      canonical_url?: unknown;
    }>(acceso, "POST", "products", {
      ...cuerpoDatos(producto),
      variants: producto.variantes.map((v) => cuerpoVariante(v, ubicacionId)),
    });
    return {
      id: id(creado.id),
      variantes: (creado.variants ?? []).map(varianteRegistrada),
      url:
        typeof creado.canonical_url === "string" ? creado.canonical_url : null,
    };
  },

  async actualizarProducto(acceso, productoId, datos) {
    await api(acceso, "PUT", `products/${productoId}`, cuerpoDatos(datos));
  },

  async cambiarVisibilidad(acceso, productoId, visible) {
    await api(acceso, "PUT", `products/${productoId}`, { published: visible });
  },

  async eliminarProducto(acceso, productoId) {
    await api(acceso, "DELETE", `products/${productoId}`);
  },

  async listarVariantes(acceso, productoId) {
    return (
      await listar<VarianteApi>(acceso, `products/${productoId}/variants`)
    ).map(varianteRegistrada);
  },

  async crearVariante(acceso, productoId, variante, ubicacionId) {
    const creada = await api<VarianteApi>(
      acceso,
      "POST",
      `products/${productoId}/variants`,
      cuerpoVariante(variante, ubicacionId),
    );
    return varianteRegistrada(creada);
  },

  async actualizarVariantes(acceso, productoId, variantes, ubicacionId) {
    if (variantes.length === 0) return;
    await api(
      acceso,
      "PATCH",
      `products/${productoId}/variants`,
      variantes.map((variante) => ({
        id: Number(variante.id),
        ...cuerpoVariante(variante, ubicacionId),
        ...(variante.imagenId ? { image_id: Number(variante.imagenId) } : {}),
      })),
    );
  },

  async eliminarVariante(acceso, productoId, varianteId) {
    await api(
      acceso,
      "DELETE",
      `products/${productoId}/variants/${varianteId}`,
    );
  },

  async subirImagen(acceso, productoId, imagen) {
    const subida = await api<{ id: unknown }>(
      acceso,
      "POST",
      `products/${productoId}/images`,
      {
        filename: imagen.nombreArchivo,
        attachment: imagen.contenido.toString("base64"),
        position: imagen.posicion,
      },
    );
    return id(subida.id);
  },

  async eliminarImagen(acceso, productoId, imagenId) {
    await api(acceso, "DELETE", `products/${productoId}/images/${imagenId}`);
  },

  async crearCategoria(acceso, nombre, padreId) {
    const creada = await api<{ id: unknown }>(acceso, "POST", "categories", {
      name: texto(nombre),
      parent: padreId ? Number(padreId) : null,
    });
    return id(creada.id);
  },

  async listarProductos(acceso) {
    const productos = await listar<{
      id: unknown;
      name: unknown;
      variants?: (VarianteApi & Json)[];
    }>(acceso, "products");
    return productos.map((producto) => ({
      id: id(producto.id),
      nombre: leerTexto(producto.name).trim(),
      variantes: (producto.variants ?? []).map((variante) => ({
        id: id(variante.id),
        sku: variante.sku ?? null,
        precio: importeLeido(variante["price"]),
        precioPromocional: importeLeido(variante["promotional_price"]),
        stock: typeof variante["stock"] === "number" ? variante["stock"] : null,
      })),
    }));
  },

  async listarCategorias(acceso) {
    const categorias = await listar<{
      id: unknown;
      name: unknown;
      description?: unknown;
      parent?: unknown;
    }>(acceso, "categories");
    return categorias.map((categoria) => ({
      id: id(categoria.id),
      nombre: leerTexto(categoria.name).trim(),
      descripcion: textoPlano(leerTexto(categoria.description)),
      padreId:
        categoria.parent === null ||
        categoria.parent === undefined ||
        categoria.parent === 0
          ? null
          : id(categoria.parent),
    }));
  },

  async listarCompras(acceso, desde) {
    const ordenes = await listar<Json>(
      acceso,
      `orders?status=any&${CON_ENVIOS}&updated_at_min=${encodeURIComponent(desde.toISOString())}`,
    );
    const completas: Json[] = [];
    for (const orden of ordenes) {
      const detalle = requiereDetalle(orden)
        ? await leerOrden(acceso, id(orden.id))
        : null;
      completas.push(detalle ?? orden);
    }
    return completas
      .map(compraLeida)
      .sort(
        (a, b) =>
          a.fechaActualizacion.getTime() - b.fechaActualizacion.getTime(),
      );
  },

  async obtenerCompra(acceso, compraId) {
    const orden = await leerOrden(acceso, compraId);
    return orden && compraLeida(orden);
  },

  async informarEnvio(acceso, compraId, aviso) {
    const orden = await leerOrden(acceso, compraId);
    if (!orden) throw new TiendanubeRechazo(404, "Order not found");
    const ordenesDeEnvio = (
      Array.isArray(orden.fulfillments) ? orden.fulfillments : []
    ).filter((envio: unknown): envio is Json => typeof envio === "object" && envio !== null);
    if (ordenesDeEnvio.length === 0) {
      throw new TiendanubeRechazo(422, "La compra no tiene órdenes de envío en Tiendanube.");
    }
    let resultado: EstadoEnvioTienda | null = null;
    for (const ordenDeEnvio of ordenesDeEnvio) {
      let estado = estadoEnvioLeido(ordenDeEnvio.status);
      const ruta = `orders/${compraId}/fulfillment-orders/${id(ordenDeEnvio.id)}`;
      const paso = pasoDelAviso(aviso.tipo, estado);
      if (paso && "estado" in paso) {
        const seguimiento = paso.estado === "DISPATCHED" && aviso.codigoSeguimiento;
        const respuesta = await api<Json>(acceso, "PATCH", ruta, {
          status: paso.estado,
          ...(seguimiento
            ? { tracking_info: { code: aviso.codigoSeguimiento, notify_customer: true } }
            : {}),
        });
        estado = respuesta.status ? estadoEnvioLeido(respuesta.status) : paso.estado;
      } else if (paso) {
        if (paso.despachar) {
          await api<Json>(acceso, "PATCH", ruta, { status: "DISPATCHED" });
          estado = "DISPATCHED";
        }
        await api<Json>(acceso, "POST", `${ruta}/tracking-events`, {
          status: paso.evento,
          happened_at: aviso.fecha.toISOString(),
        });
        if (paso.evento === "delivered") estado = "DELIVERED";
      }
      resultado ??= estado;
    }
    return resultado;
  },
};
