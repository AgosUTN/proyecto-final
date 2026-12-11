import { Estado } from '@core/estados/estados';
import { formatearArs } from '@core/formatters/ars.pipe';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import {
  AplicableA,
  DescuentoFilaDto,
  EstadoDescuento,
  TipoDescuento,
} from './models/descuento.dto';

export const NOMBRE_MAXIMO = 100;
export const CANTIDAD_MINIMA_MAXIMA = 99_999;

const porcentaje = new PorcentajePipe();
const fecha = new FechaPipe();

/** Estado derivado de las fechas (decisiones de implementación, DESCUENTO) y su familia de color. */
export const ESTADO_DESCUENTO: Record<EstadoDescuento, Estado> = {
  VIGENTE: { texto: 'Vigente', tono: 'exito' },
  PROGRAMADO: { texto: 'Programado', tono: 'info' },
  FINALIZADO: { texto: 'Finalizado', tono: 'neutro' },
  CANCELADO: { texto: 'Cancelado', tono: 'neutro' },
};

export const TEXTO_APLICABLE_A: Record<AplicableA, string> = {
  TODA_TIENDA: 'Toda la tienda',
  CATEGORIA: 'Categoría',
  PRODUCTO: 'Producto',
  PRODUCTO_VARIANTE: 'Variante',
};

export const TEXTO_TIPO: Record<TipoDescuento, string> = {
  PORCENTAJE: 'Porcentaje',
  FIJO_MONTO: 'Importe por unidad',
};

/** «12,5 %» o «$350 por unidad». */
export function textoDeValor(d: Pick<DescuentoFilaDto, 'tipoDescuento' | 'valor'>): string {
  return d.tipoDescuento === 'PORCENTAJE'
    ? porcentaje.transform(d.valor, 2)
    : `${formatearArs(d.valor)} por unidad`;
}

/** «Toda la tienda», «Categoría Cristalería», «Producto Copa de vino». */
export function textoDeAlcance(d: Pick<DescuentoFilaDto, 'aplicableA' | 'alcance'>): string {
  return d.aplicableA === 'TODA_TIENDA' || !d.alcance ? TEXTO_APLICABLE_A[d.aplicableA] : d.alcance;
}

/** «Desde 1 unidad», «Desde 3 unidades». */
export function textoDeCantidad(cantidad: number): string {
  return cantidad === 1 ? 'Desde 1 unidad' : `Desde ${cantidad.toLocaleString('es-AR')} unidades`;
}

/** «01/12/2026 al 31/12/2026»; un solo día, «14/12/2026». */
export function textoDeVigencia(d: Pick<DescuentoFilaDto, 'fechaInicio' | 'fechaFin'>): string {
  return d.fechaInicio === d.fechaFin
    ? fecha.transform(d.fechaInicio)
    : `${fecha.transform(d.fechaInicio)} al ${fecha.transform(d.fechaFin)}`;
}

/** Solo los descuentos programados o vigentes se editan o se cancelan: los demás son históricos. */
export function esModificable(d: Pick<DescuentoFilaDto, 'estado'>): boolean {
  return d.estado === 'PROGRAMADO' || d.estado === 'VIGENTE';
}

/** Día de hoy en Argentina, como `2026-12-11`: el valor inicial de las fechas del formulario. */
export function hoyEnArgentina(ahora = new Date()): string {
  return new Date(ahora.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** «14/12/2026»: un día de la vigencia, en solo lectura. */
export function textoDeFecha(dia: string): string {
  return fecha.transform(dia);
}
