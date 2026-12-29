import {
  TiendanubeNoDisponible,
  TiendanubeRechazo,
  pasoDelAviso,
  type AccesoTienda,
  type AvisoTienda,
  type CompraEnTienda,
  type EstadoEnvioTienda,
  type ActualizacionVariante,
  type DatosProductoTienda,
  type ImagenTienda,
  type ProductoTienda,
  type TiendaOnline,
  type VarianteRegistrada,
  type VarianteTienda,
} from "./tiendanube";

/** Producto publicado en la tienda simulada. */
export interface ProductoSimulado extends DatosProductoTienda {
  id: string;
  variantes: (VarianteTienda & { id: string; imagenId: string | null })[];
  imagenes: {
    id: string;
    nombreArchivo: string;
    posicion: number;
    bytes: number;
  }[];
}

/** Credencial que entrega el simulador al canjear cualquier código. */
const TIENDA_ID = "1000001";
const TOKEN = "token-simulado";

let siguienteId = 1;
const productos = new Map<string, ProductoSimulado>();
const categorias = new Map<
  string,
  { nombre: string; padreId: string | null; descripcion?: string }
>();
const solicitudesSinRespuesta = new Set<string>();
const compras = new Map<string, CompraEnTienda>();
/** Estado de la orden de envío de cada compra simulada (una por compra) y avisos recibidos, en orden. */
const envios = new Map<string, EstadoEnvioTienda>();
const avisos: (AvisoTienda & { compraId: string })[] = [];

function nuevoId(): string {
  return String(siguienteId++);
}

function verificarAcceso(acceso: AccesoTienda): void {
  if (acceso.tiendaId !== TIENDA_ID || acceso.token !== TOKEN) {
    throw new TiendanubeRechazo(401, "Invalid access token");
  }
}

function buscarProducto(productoId: string): ProductoSimulado {
  const producto = productos.get(productoId);
  if (!producto) throw new TiendanubeRechazo(404, "Product not found");
  return producto;
}

/**
 * Reglas para probar las respuestas de Tiendanube, como en el simulador de ARCA: una variante con un precio terminado
 * en ,97 se rechaza, y la primera solicitud con un precio terminado en ,98 queda sin respuesta.
 */
function aplicarReglas(variantes: VarianteTienda[]): void {
  if (variantes.some((variante) => variante.precio.endsWith(".97"))) {
    throw new TiendanubeRechazo(422, '{"price":["is invalid"]}');
  }
  const sinRespuesta = variantes.filter((variante) =>
    variante.precio.endsWith(".98"),
  );
  if (
    sinRespuesta.length > 0 &&
    !sinRespuesta.some((variante) => solicitudesSinRespuesta.has(variante.sku))
  ) {
    for (const variante of sinRespuesta)
      solicitudesSinRespuesta.add(variante.sku);
    throw new TiendanubeNoDisponible(
      "La tienda simulada no respondió la solicitud.",
    );
  }
}

function verificarVariantes(
  atributos: string[],
  variantes: VarianteTienda[],
): void {
  const combinaciones = new Set<string>();
  for (const variante of variantes) {
    if (variante.valores.length !== atributos.length) {
      throw new TiendanubeRechazo(
        422,
        '{"values":["must match the product attributes"]}',
      );
    }
    const clave = variante.valores.join("|");
    if (combinaciones.has(clave))
      throw new TiendanubeRechazo(422, "Variants cannot be repeated");
    combinaciones.add(clave);
  }
}

function registrada(variante: {
  id: string;
  sku: string;
  valores: string[];
}): VarianteRegistrada {
  return { id: variante.id, sku: variante.sku, valores: [...variante.valores] };
}

/**
 * Tienda simulada (`SERVICIO_TIENDANUBE=simulado`): no se comunica con Tiendanube y guarda en memoria lo que se publica,
 * hasta que el servidor se reinicia. La autorización vuelve directamente al retorno del sistema.
 */
export const tiendanubeSimulado: TiendaOnline = {
  direccionAutorizacion(_appId, state) {
    return `/api/tiendanube-retorno?code=codigo-simulado&state=${encodeURIComponent(state)}`;
  },

  async autorizar(_aplicacion, codigo) {
    if (!codigo)
      throw new TiendanubeRechazo(400, "The authorization code is invalid");
    return {
      tiendaId: TIENDA_ID,
      token: TOKEN,
      permisos: "write_products,read_locations,read_orders,write_fulfillment_orders",
    };
  },

  async datosTienda(acceso) {
    verificarAcceso(acceso);
    return {
      nombre: "Tienda simulada",
      url: "https://tienda-simulada.test",
      ubicacionId: null,
    };
  },

  async buscarPorSku(acceso, sku) {
    verificarAcceso(acceso);
    for (const producto of productos.values()) {
      if (producto.variantes.some((variante) => variante.sku === sku))
        return producto.id;
    }
    return null;
  },

  async crearProducto(acceso, producto: ProductoTienda) {
    verificarAcceso(acceso);
    verificarVariantes(producto.atributos, producto.variantes);
    aplicarReglas(producto.variantes);
    const id = nuevoId();
    const { variantes, ...datos } = producto;
    const simulado: ProductoSimulado = {
      ...datos,
      id,
      variantes: variantes.map((variante) => ({
        ...variante,
        id: nuevoId(),
        imagenId: null,
      })),
      imagenes: [],
    };
    productos.set(id, simulado);
    return {
      id,
      variantes: simulado.variantes.map(registrada),
      url: `https://tienda-simulada.test/productos/${id}`,
    };
  },

  async actualizarProducto(acceso, productoId, datos) {
    verificarAcceso(acceso);
    const producto = buscarProducto(productoId);
    verificarVariantes(datos.atributos, producto.variantes);
    Object.assign(producto, datos);
  },

  async cambiarVisibilidad(acceso, productoId, visible) {
    verificarAcceso(acceso);
    buscarProducto(productoId).visible = visible;
  },

  async eliminarProducto(acceso, productoId) {
    verificarAcceso(acceso);
    buscarProducto(productoId);
    productos.delete(productoId);
  },

  async listarVariantes(acceso, productoId) {
    verificarAcceso(acceso);
    return buscarProducto(productoId).variantes.map(registrada);
  },

  async crearVariante(acceso, productoId, variante) {
    verificarAcceso(acceso);
    const producto = buscarProducto(productoId);
    verificarVariantes(producto.atributos, [...producto.variantes, variante]);
    aplicarReglas([variante]);
    const nueva = { ...variante, id: nuevoId(), imagenId: null };
    producto.variantes.push(nueva);
    return registrada(nueva);
  },

  async actualizarVariantes(
    acceso,
    productoId,
    variantes: ActualizacionVariante[],
  ) {
    verificarAcceso(acceso);
    const producto = buscarProducto(productoId);
    aplicarReglas(variantes);
    for (const cambio of variantes) {
      const variante = producto.variantes.find(
        (existente) => existente.id === cambio.id,
      );
      if (!variante) throw new TiendanubeRechazo(404, "Variant not found");
      Object.assign(variante, cambio);
    }
    verificarVariantes(producto.atributos, producto.variantes);
  },

  async eliminarVariante(acceso, productoId, varianteId) {
    verificarAcceso(acceso);
    const producto = buscarProducto(productoId);
    if (producto.variantes.length === 1) {
      throw new TiendanubeRechazo(
        422,
        "The last variant of a product cannot be deleted",
      );
    }
    const indice = producto.variantes.findIndex(
      (variante) => variante.id === varianteId,
    );
    if (indice < 0) throw new TiendanubeRechazo(404, "Variant not found");
    producto.variantes.splice(indice, 1);
  },

  async subirImagen(acceso, productoId, imagen: ImagenTienda) {
    verificarAcceso(acceso);
    const producto = buscarProducto(productoId);
    const id = nuevoId();
    producto.imagenes.push({
      id,
      nombreArchivo: imagen.nombreArchivo,
      posicion: imagen.posicion,
      bytes: imagen.contenido.length,
    });
    return id;
  },

  async eliminarImagen(acceso, productoId, imagenId) {
    verificarAcceso(acceso);
    const producto = buscarProducto(productoId);
    const indice = producto.imagenes.findIndex(
      (imagen) => imagen.id === imagenId,
    );
    if (indice < 0) throw new TiendanubeRechazo(404, "Image not found");
    producto.imagenes.splice(indice, 1);
  },

  async crearCategoria(acceso, nombre, padreId) {
    verificarAcceso(acceso);
    if (padreId !== null && !categorias.has(padreId))
      throw new TiendanubeRechazo(422, '{"parent":["is invalid"]}');
    const id = nuevoId();
    categorias.set(id, { nombre, padreId });
    return id;
  },

  async listarProductos(acceso) {
    verificarAcceso(acceso);
    return [...productos.values()].map((producto) => ({
      id: producto.id,
      nombre: producto.nombre,
      variantes: producto.variantes.map((variante) => ({
        id: variante.id,
        sku: variante.sku,
        precio: variante.precio,
        precioPromocional: variante.precioPromocional,
        stock: variante.stock,
      })),
    }));
  },

  async listarCategorias(acceso) {
    verificarAcceso(acceso);
    return [...categorias].map(([id, categoria]) => ({
      id,
      nombre: categoria.nombre,
      descripcion: categoria.descripcion ?? "",
      padreId: categoria.padreId,
    }));
  },

  async listarCompras(acceso, desde) {
    verificarAcceso(acceso);
    return [...compras.values()]
      .filter((compra) => compra.fechaActualizacion >= desde)
      .sort(
        (a, b) =>
          a.fechaActualizacion.getTime() - b.fechaActualizacion.getTime(),
      )
      .map((compra) => structuredClone(compra));
  },

  async obtenerCompra(acceso, compraId) {
    verificarAcceso(acceso);
    const compra = compras.get(compraId);
    return compra ? structuredClone(compra) : null;
  },

  async informarEnvio(acceso, compraId, aviso) {
    verificarAcceso(acceso);
    if (!compras.has(compraId)) throw new TiendanubeRechazo(404, "Order not found");
    let estado = envios.get(compraId) ?? "UNPACKED";
    const paso = pasoDelAviso(aviso.tipo, estado);
    if (paso && "estado" in paso) estado = paso.estado;
    else if (paso) estado = paso.evento === "delivered" ? "DELIVERED" : "DISPATCHED";
    envios.set(compraId, estado);
    avisos.push({ ...aviso, compraId });
    return estado;
  },
};

/** Lo publicado en la tienda simulada, para los tests. */
export function tiendaSimulada() {
  return { productos, categorias, compras, envios, avisos };
}

/**
 * Registra o reemplaza una compra en la tienda simulada, como si se hubiera realizado en Tiendanube. Lo que no se
 * indica toma un valor de una compra pendiente de pago con envío. Lo usan los tests.
 */
export function registrarCompraSimulada(
  compra: Partial<CompraEnTienda> & Pick<CompraEnTienda, "id">,
): CompraEnTienda {
  const ahora = new Date();
  const anterior = compras.get(compra.id);
  const completa: CompraEnTienda = {
    numero: compra.id,
    cancelada: false,
    estadoPago: "PENDIENTE",
    fechaCreacion: ahora,
    fechaActualizacion: ahora,
    fechaPago: null,
    fechaCancelacion: null,
    total: "0.00",
    envio: "0.00",
    metodoPago: "credit_card",
    nombreMedioPago: "Mercado Pago",
    comprador: { nombre: "Comprador de la tienda", documento: null, razonSocial: null },
    retiro: false,
    direccion: null,
    lineas: [],
    ...anterior,
    ...compra,
  };
  compras.set(compra.id, completa);
  return completa;
}

/** Vacía la tienda simulada y sus reglas. Lo usan los tests. */
export function reiniciarTiendanubeSimulado(): void {
  compras.clear();
  envios.clear();
  avisos.length = 0;
  siguienteId = 1;
  productos.clear();
  categorias.clear();
  solicitudesSinRespuesta.clear();
}
