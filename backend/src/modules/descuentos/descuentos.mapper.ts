import { diaEnArgentina } from '../../shared/fecha';
import type { ProductoVariante } from '../productos/producto-variante.entity';
import type { Descuento } from './descuento.entity';
import type { DescuentoDetalleDto, DescuentoFilaDto } from './descuentos.dto';
import type { EstadoDescuento } from './descuentos.schemas';

/** «Copa de vino · Ámbar · 350 ml»: el producto y los atributos que tiene la variante. */
export function nombreDeVariante(variante: ProductoVariante): string {
  return [variante.producto.nombre, variante.color, variante.material, variante.tamanio].filter(Boolean).join(' · ');
}

/** Estado derivado (decisiones de implementación, DESCUENTO), con el día de hoy en Argentina. */
export function estadoDeDescuento(d: Descuento, hoy = diaEnArgentina()): EstadoDescuento {
  if (d.fechaCancelacion) return 'CANCELADO';
  if (d.fechaInicio > hoy) return 'PROGRAMADO';
  if (d.fechaFin < hoy) return 'FINALIZADO';
  return 'VIGENTE';
}

/** Requiere `categoria`, `producto` y `variante.producto` cargados. */
export const DescuentoMapper = {
  fila: (d: Descuento): DescuentoFilaDto => ({
    id: d.id,
    nombre: d.nombre,
    tipoDescuento: d.tipoDescuento,
    valor: d.valor,
    aplicableA: d.aplicableA,
    alcance: d.categoria?.nombre ?? d.producto?.nombre ?? (d.variante ? nombreDeVariante(d.variante) : null),
    cantidadMinimaCompra: d.cantidadMinimaCompra,
    fechaInicio: d.fechaInicio,
    fechaFin: d.fechaFin,
    fechaCancelacion: d.fechaCancelacion ?? null,
    estado: estadoDeDescuento(d),
  }),
  detalle: (d: Descuento): DescuentoDetalleDto => ({
    ...DescuentoMapper.fila(d),
    categoria: d.categoria ? { id: d.categoria.id, nombre: d.categoria.nombre } : null,
    producto: d.producto ? { id: d.producto.id, nombre: d.producto.nombre } : null,
    variante: d.variante
      ? { id: d.variante.id, nombre: nombreDeVariante(d.variante), codigoSku: d.variante.codigoSku }
      : null,
    fechaUltimaModificacion: d.fechaUltimaModificacion.toISOString(),
  }),
};
