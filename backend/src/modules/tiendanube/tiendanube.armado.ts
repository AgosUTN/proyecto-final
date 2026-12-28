import { createHash } from "node:crypto";
import { porcentajeDeCentavos } from "../../shared/dinero";
import type { ProductoPrecio } from "../productos/producto-precio.entity";
import type { ProductoVariante } from "../productos/producto-variante.entity";
import type { Producto } from "../productos/producto.entity";
import type { VarianteFoto } from "../productos/variante-foto.entity";
import type { DatosProductoTienda, VarianteTienda } from "./tiendanube";

/** Valor que se publica en un atributo que la variante no tiene (decisiones de implementación, `PUBLICACION_TIENDANUBE`). */
export const VALOR_SIN_ATRIBUTO = "Único";

/** Atributos de una variante, en el orden en que se publican. */
const ATRIBUTOS = [
  { nombre: "Tamaño", valor: (v: ProductoVariante) => v.tamanio },
  { nombre: "Color", valor: (v: ProductoVariante) => v.color },
  { nombre: "Material", valor: (v: ProductoVariante) => v.material },
] as const;

/** Variante del sistema con los datos que se publican. */
export interface VarianteArmada {
  variante: ProductoVariante;
  datos: VarianteTienda;
}

/** Producto listo para publicar: datos generales, variantes y fotos en el orden en que se suben. */
export interface PublicacionArmada {
  datos: DatosProductoTienda;
  variantes: VarianteArmada[];
  fotos: VarianteFoto[];
  /** Foto con la que se muestra cada variante, por su id: la primera propia o la primera de la principal. */
  fotoDeVariante: Map<number, VarianteFoto | null>;
  /** Huella de lo que se envía: si no cambia, la publicación no se actualiza. */
  huella: string;
  /** Huella sin el precio ni el stock: si no cambia, solo se actualizan las variantes. */
  huellaCatalogo: string;
}

/** Precio vigente del producto en centavos (RNS-STK-18), o `null` si no tiene. */
export function precioVigente(
  producto: Producto,
  ahora = new Date(),
): number | null {
  const vigente = producto.precios
    .getItems()
    .filter((precio: ProductoPrecio) => precio.precioDesde <= ahora)
    .sort((a, b) => b.precioDesde.getTime() - a.precioDesde.getTime())[0];
  return vigente?.valor ?? null;
}

/** Importe en centavos como lo recibe Tiendanube: `"14900.00"`. */
export function importe(centavos: number): string {
  const signo = centavos < 0 ? "-" : "";
  const absoluto = Math.abs(centavos);
  return `${signo}${Math.trunc(absoluto / 100)}.${String(absoluto % 100).padStart(2, "0")}`;
}

function hash(valor: unknown): string {
  return createHash("sha256").update(JSON.stringify(valor)).digest("hex");
}

/** Precio promocional con el descuento de la variante, o `null` si no tiene uno. */
function precioConDescuento(
  precio: number,
  porcentaje: number | undefined,
): string | null {
  if (!porcentaje) return null;
  return importe(precio - porcentajeDeCentavos(precio, porcentaje));
}

function decimal(
  valor: number | null | undefined,
  decimales: number,
): string | null {
  return valor == null ? null : Number(valor).toFixed(decimales);
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Descripción como HTML: cada línea con texto en un párrafo, escapada. */
export function descripcionHtml(descripcion: string): string {
  return descripcion
    .split(/\r?\n/)
    .map((linea) => linea.trim())
    .filter((linea) => linea.length > 0)
    .map((linea) => `<p>${escaparHtml(linea)}</p>`)
    .join("");
}

/** Variantes activas, con la principal primero y luego en orden de alta. */
export function variantesPublicables(producto: Producto): ProductoVariante[] {
  return producto.variantes
    .getItems()
    .filter((variante) => variante.activo)
    .sort(
      (a, b) => Number(b.esPrincipal) - Number(a.esPrincipal) || a.id - b.id,
    );
}

/** Datos que faltan para que Tiendanube calcule el envío. */
export function avisosDeEnvio(producto: Producto): ("PESO" | "MEDIDAS")[] {
  const avisos: ("PESO" | "MEDIDAS")[] = [];
  if (producto.pesoUnitario == null) avisos.push("PESO");
  const variantes = variantesPublicables(producto);
  if (
    variantes.some(
      (v) => v.altoCm == null || v.anchoCm == null || v.largoCm == null,
    )
  )
    avisos.push("MEDIDAS");
  return avisos;
}

export interface OpcionesArmado {
  /** Precio que se publica, en centavos, tal como está registrado: el propio de la tienda o el de venta vigente. */
  precio: number;
  /** Porcentaje del descuento vigente de cada variante, por su id; sin descuento, no figura. */
  descuentos: Map<number, number>;
  /** Unidades que se descuentan del stock disponible de cada variante. */
  stockSeguridad: number;
  /** Si los precios del sistema incluyen el IVA; si no, se publica con la alícuota general agregada. */
  preciosIncluyenIva: boolean;
  alicuotaIvaGeneral: number;
  categoriaId: string | null;
}

/**
 * Arma lo que se publica de un producto (decisiones de implementación, `PUBLICACION_TIENDANUBE`). El producto llega con
 * sus variantes, su stock, sus fotos y sus precios cargados.
 */
export function armarPublicacion(
  producto: Producto,
  opciones: OpcionesArmado,
): PublicacionArmada {
  const variantes = variantesPublicables(producto);
  const atributos = ATRIBUTOS.filter((atributo) =>
    variantes.some((v) => atributo.valor(v)?.trim()),
  );
  const precio = opciones.preciosIncluyenIva
    ? opciones.precio
    : opciones.precio +
      porcentajeDeCentavos(opciones.precio, opciones.alicuotaIvaGeneral);

  const datos: DatosProductoTienda = {
    nombre: producto.nombre,
    descripcion: descripcionHtml(producto.descripcion),
    atributos: atributos.map((atributo) => atributo.nombre),
    categoriaId: opciones.categoriaId,
    visible: producto.activo,
  };

  const armadas: VarianteArmada[] = variantes.map((variante) => ({
    variante,
    datos: {
      sku: variante.codigoSku,
      valores: atributos.map(
        (atributo) => atributo.valor(variante)?.trim() || VALOR_SIN_ATRIBUTO,
      ),
      precio: importe(precio),
      precioPromocional: precioConDescuento(
        precio,
        opciones.descuentos.get(variante.id),
      ),
      stock: Math.max(
        0,
        (variante.stock?.cantidadDisponible ?? 0) - opciones.stockSeguridad,
      ),
      peso: decimal(producto.pesoUnitario, 3),
      alto: decimal(variante.altoCm, 2),
      ancho: decimal(variante.anchoCm, 2),
      profundidad: decimal(variante.largoCm, 2),
    },
  }));

  // RNS-STK-04/06: cada variante con sus fotos en orden; primero las de la principal
  const fotos = variantes.flatMap((variante) =>
    [...variante.fotos.getItems()].sort((a, b) => a.orden - b.orden),
  );
  const principal =
    variantes.find((variante) => variante.esPrincipal) ?? variantes[0];
  const primeraFoto = (variante: ProductoVariante | undefined) =>
    variante
      ? ([...variante.fotos.getItems()].sort((a, b) => a.orden - b.orden)[0] ??
        null)
      : null;
  // RNS-STK-05: una variante sin fotos propias se muestra con la de la principal
  const fotoDeVariante = new Map(
    variantes.map(
      (v) => [v.id, primeraFoto(v) ?? primeraFoto(principal)] as const,
    ),
  );

  const huella = hash({
    datos,
    variantes: armadas.map((armada) => ({
      id: armada.variante.id,
      ...armada.datos,
    })),
    fotos: fotos.map((foto) => foto.id),
  });
  const huellaCatalogo = hash({
    datos,
    variantes: armadas.map(
      ({
        variante,
        datos: { precio: _p, precioPromocional: _pp, stock: _s, ...resto },
      }) => ({
        id: variante.id,
        ...resto,
      }),
    ),
    fotos: fotos.map((foto) => foto.id),
  });

  return {
    datos,
    variantes: armadas,
    fotos,
    fotoDeVariante,
    huella,
    huellaCatalogo,
  };
}
