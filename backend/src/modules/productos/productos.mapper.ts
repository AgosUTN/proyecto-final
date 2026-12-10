import { centavosAMonto } from '../../shared/dinero';
import type { ProductoCosto } from './producto-costo.entity';
import type { ProductoPrecio } from './producto-precio.entity';
import type { ProductoVariante } from './producto-variante.entity';
import type { Producto } from './producto.entity';
import type { HistorialDto, ProductoDetalleDto, ProductoFilaDto, VarianteDto } from './productos.dto';

/** RNS-STK-18: el registro más reciente que no sea posterior al momento de consulta. */
function vigente<T>(registros: T[], desde: (registro: T) => Date, ahora = new Date()): T | null {
  return registros
    .filter((registro) => desde(registro) <= ahora)
    .sort((a, b) => desde(b).getTime() - desde(a).getTime())[0] ?? null;
}

function numeroONulo(valor: number | null | undefined): number | null {
  return valor == null ? null : Number(valor);
}

/** El registro de fecha futura más cercana; `null` si no hay ninguno programado. */
function proximo<T>(registros: T[], desde: (registro: T) => Date, ahora = new Date()): T | null {
  return registros
    .filter((registro) => desde(registro) > ahora)
    .sort((a, b) => desde(a).getTime() - desde(b).getTime())[0] ?? null;
}

const precioVigente = (p: Producto) => vigente<ProductoPrecio>(p.precios.getItems(), (r) => r.precioDesde);
const costoVigente = (p: Producto) => vigente<ProductoCosto>(p.costos.getItems(), (r) => r.fechaDesde);

/** Variantes con la principal primero y luego en orden de alta. */
function variantesOrdenadas(p: Producto): ProductoVariante[] {
  return [...p.variantes.getItems()].sort((a, b) => Number(b.esPrincipal) - Number(a.esPrincipal) || a.id - b.id);
}

const VarianteMapper = (v: ProductoVariante): VarianteDto => ({
  id: v.id,
  codigoSku: v.codigoSku,
  color: v.color ?? null,
  material: v.material ?? null,
  tamanio: v.tamanio ?? null,
  esPrincipal: v.esPrincipal,
  altoCm: numeroONulo(v.altoCm),
  anchoCm: numeroONulo(v.anchoCm),
  largoCm: numeroONulo(v.largoCm),
  activo: v.activo,
  stockDisponible: v.stock?.cantidadDisponible ?? 0,
  fotos: v.fotos.isInitialized()
    ? v.fotos.getItems().map((f) => ({ id: f.id, url: f.url, orden: f.orden }))
    : [],
});

/** Historial ordenado del más reciente al más antiguo, marcando el registro vigente. */
function historialDe<T>(registros: T[], desde: (registro: T) => Date, valor: (registro: T) => number) {
  const vigenteActual = vigente(registros, desde);
  return registros.map((registro) => ({
    valor: centavosAMonto(valor(registro)),
    desde: desde(registro).toISOString(),
    vigente: registro === vigenteActual,
  }));
}

export const HistorialMapper = (precios: ProductoPrecio[], costos: ProductoCosto[]): HistorialDto => ({
  precios: historialDe(precios, (r) => r.precioDesde, (r) => r.valor),
  costos: historialDe(costos, (r) => r.fechaDesde, (r) => r.valor),
});

/**
 * Requiere `categoria`, `precios`, `variantes`, `variantes.stock` y `variantes.fotos` cargados; el detalle, además,
 * `costos` y `proveedores`.
 */
export const ProductoMapper = {
  fila: (p: Producto): ProductoFilaDto => {
    const precio = precioVigente(p);
    return {
      id: p.id,
      tipo: p.tipo,
      nombre: p.nombre,
      codigoInterno: p.codigoInterno,
      categoria: p.categoria.nombre,
      cantidadVariantes: p.variantes.getItems().length,
      precio: precio ? centavosAMonto(precio.valor) : null,
      precioProximo: (() => {
        const siguiente = proximo<ProductoPrecio>(p.precios.getItems(), (r) => r.precioDesde);
        return siguiente
          ? { valor: centavosAMonto(siguiente.valor), desde: siguiente.precioDesde.toISOString() }
          : null;
      })(),
      fotoPrincipal: (() => {
        const principal = p.variantes.getItems().find((v) => v.esPrincipal);
        return principal?.fotos.isInitialized() ? (principal.fotos.getItems()[0]?.url ?? null) : null;
      })(),
      stockDisponible: p.variantes.getItems().reduce((total, v) => total + (v.stock?.cantidadDisponible ?? 0), 0),
      stockMinimo: p.stockMinimo,
      activo: p.activo,
    };
  },

  detalle: (p: Producto): ProductoDetalleDto => {
    const precio = precioVigente(p);
    const costo = costoVigente(p);
    return {
      ...ProductoMapper.fila(p),
      descripcion: p.descripcion,
      categoriaId: p.categoria.id,
      proveedores: p.proveedores
        .getItems()
        .map((proveedor) => ({ id: proveedor.id, razonSocial: proveedor.razonSocial }))
        .sort((a, b) => a.razonSocial.localeCompare(b.razonSocial, 'es')),
      pesoUnitario: numeroONulo(p.pesoUnitario),
      tamanioPorCapacidad: p.tamanioPorCapacidad,
      usaToleranciaBase: p.usaToleranciaBase,
      toleranciaPrecioPorcentaje: numeroONulo(p.toleranciaPrecioPorcentaje),
      toleranciaCantidadPorcentaje: numeroONulo(p.toleranciaCantidadPorcentaje),
      precioVigente: precio
        ? { valor: centavosAMonto(precio.valor), desde: precio.precioDesde.toISOString() }
        : null,
      costoVigente: costo
        ? { valor: centavosAMonto(costo.valor), desde: costo.fechaDesde.toISOString() }
        : null,
      variantes: variantesOrdenadas(p).map(VarianteMapper),
      fechaCreacion: p.fechaCreacion.toISOString(),
    };
  },
};
