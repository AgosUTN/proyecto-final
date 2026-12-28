import { redondearPorcentaje } from '../../shared/porcentaje';
import { TipoProducto } from './producto.entity';

/** Tolerancias propias de un producto, como las guarda la entidad o como llegan en el formulario. */
export interface ToleranciasDeProducto {
  usaToleranciaBase: boolean;
  toleranciaPrecioPorcentaje?: number | null;
  toleranciaCantidadPorcentaje?: number | null;
}

/** Tolerancias generales de `TOLERANCIA_COMPRA` que pueden reemplazar a las del producto. */
export interface ToleranciasBase {
  toleranciaPrecioPorcentaje: number;
  toleranciaCantidadPorcentaje: number;
}

/** Porcentajes que usan los controles de precio y de cantidad de una compra. */
export interface ToleranciasEfectivas {
  precio: number;
  cantidad: number;
}

export type CampoTolerancia = 'toleranciaPrecioPorcentaje' | 'toleranciaCantidadPorcentaje';
export type ErrorDeTolerancia = 'REQUERIDO' | 'VALOR_NO_PERMITIDO';

/**
 * Tolerancias que usan los controles de compra para un producto (decisiones de implementación, TOLERANCIA_COMPRA):
 * las propias si no usa la tolerancia base; si no, las generales. En un servicio, la de cantidad es siempre 0. La
 * tolerancia total no existe por producto: siempre es la general.
 */
export function toleranciasEfectivas(
  producto: ToleranciasDeProducto & { tipo: TipoProducto },
  base: ToleranciasBase,
): ToleranciasEfectivas {
  const propias = !producto.usaToleranciaBase;
  const precio = propias ? producto.toleranciaPrecioPorcentaje : base.toleranciaPrecioPorcentaje;
  const cantidad =
    producto.tipo === TipoProducto.SERVICIO
      ? 0
      : propias
        ? producto.toleranciaCantidadPorcentaje
        : base.toleranciaCantidadPorcentaje;
  if (precio == null || cantidad == null) {
    // Lo impide la validación del formulario: un producto con tolerancias propias las tiene a las dos
    throw new Error('El producto usa tolerancias propias y no tiene alguna de ellas.');
  }
  return { precio: Number(precio), cantidad: Number(cantidad) };
}

/**
 * Controla las tolerancias indicadas en el formulario (decisiones de implementación, PRODUCTO): con la tolerancia
 * base deben llegar en nulo; con tolerancias propias son obligatorias. Devuelve el código de cada campo con error.
 */
export function erroresDeTolerancias(
  dto: ToleranciasDeProducto,
  campos: readonly CampoTolerancia[],
): Partial<Record<CampoTolerancia, ErrorDeTolerancia>> {
  const errores: Partial<Record<CampoTolerancia, ErrorDeTolerancia>> = {};
  for (const campo of campos) {
    const valor = dto[campo];
    if (dto.usaToleranciaBase && valor != null) errores[campo] = 'VALOR_NO_PERMITIDO';
    if (!dto.usaToleranciaBase && valor == null) errores[campo] = 'REQUERIDO';
  }
  return errores;
}

/**
 * Valores que se guardan en el producto: nulos con la tolerancia base y redondeados a dos decimales si son propios. En
 * un servicio, la de cantidad se guarda siempre en 0 y lo que llegue en ese campo se ignora.
 */
export function toleranciasAGuardar(tipo: TipoProducto, dto: ToleranciasDeProducto): Required<ToleranciasDeProducto> {
  const propia = (valor: number | null | undefined) =>
    dto.usaToleranciaBase || valor == null ? null : redondearPorcentaje(valor);
  return {
    usaToleranciaBase: dto.usaToleranciaBase,
    toleranciaPrecioPorcentaje: propia(dto.toleranciaPrecioPorcentaje),
    toleranciaCantidadPorcentaje: tipo === TipoProducto.SERVICIO ? 0 : propia(dto.toleranciaCantidadPorcentaje),
  };
}
