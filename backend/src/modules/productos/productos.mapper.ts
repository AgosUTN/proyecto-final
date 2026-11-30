import { dinero } from '../../shared/dinero';
import type { ProductoCosto } from './producto-costo.entity';
import type { ProductoPrecio } from './producto-precio.entity';
import type { ProductoVariante } from './producto-variante.entity';
import type { Producto } from './producto.entity';
import type { ProductoDetalleDto, ProductoFilaDto, VarianteDto } from './productos.dto';

/** RNS-STK-18: el registro más reciente que no sea posterior al momento de consulta. */
function vigente<T>(registros: T[], desde: (registro: T) => Date, ahora = new Date()): T | null {
  return registros
    .filter((registro) => desde(registro) <= ahora)
    .sort((a, b) => desde(b).getTime() - desde(a).getTime())[0] ?? null;
}

function numeroONulo(valor: number | null | undefined): number | null {
  return valor == null ? null : Number(valor);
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
});

/** Requiere `categoria`, `precios`, `variantes` y `variantes.stock` cargados; el detalle, además, `costos` y `proveedores`. */
export const ProductoMapper = {
  fila: (p: Producto): ProductoFilaDto => {
    const precio = precioVigente(p);
    return {
      id: p.id,
      nombre: p.nombre,
      codigoInterno: p.codigoInterno,
      categoria: p.categoria.nombre,
      cantidadVariantes: p.variantes.getItems().length,
      precio: precio ? dinero.redondear(Number(precio.valor)) : null,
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
      precioVigente: precio
        ? { valor: dinero.redondear(Number(precio.valor)), desde: precio.precioDesde.toISOString() }
        : null,
      costoVigente: costo
        ? { valor: dinero.redondear(Number(costo.valor)), desde: costo.fechaDesde.toISOString() }
        : null,
      variantes: variantesOrdenadas(p).map(VarianteMapper),
      fechaCreacion: p.fechaCreacion.toISOString(),
    };
  },
};
