import { em } from '../../shared/db/orm';
import { redondearPorcentaje } from '../../shared/porcentaje';
import { ToleranciaCompra } from './tolerancia-compra.entity';
import type { ToleranciaCompraEdicionDto } from './tolerancias-compra.schemas';

/**
 * Tolerancias de compra generales: registro único, solo editable (convenciones, sección 7.5; decisiones de
 * implementación, TOLERANCIA_COMPRA).
 */
export const toleranciasCompraService = {
  /** Las tolerancias vigentes. Si no existen, el manejador central responde 404 `NO_ENCONTRADO`. */
  obtener(): Promise<ToleranciaCompra> {
    return em().findOneOrFail(ToleranciaCompra, { id: { $gt: 0 } }, { orderBy: { id: 'asc' } });
  },

  async actualizar(dto: ToleranciaCompraEdicionDto): Promise<ToleranciaCompra> {
    const tolerancias = await this.obtener();
    tolerancias.toleranciaPrecioPorcentaje = redondearPorcentaje(dto.toleranciaPrecioPorcentaje);
    tolerancias.toleranciaCantidadPorcentaje = redondearPorcentaje(dto.toleranciaCantidadPorcentaje);
    tolerancias.toleranciaTotalPorcentaje = redondearPorcentaje(dto.toleranciaTotalPorcentaje);
    await em().flush();
    return tolerancias;
  },

  /** Crea el registro al arrancar, con las tres tolerancias en 0, si no existe. Devuelve si lo creó. */
  async asegurarRegistro(): Promise<boolean> {
    if ((await em().count(ToleranciaCompra, {})) > 0) return false;
    em().create(ToleranciaCompra, {
      toleranciaPrecioPorcentaje: 0,
      toleranciaCantidadPorcentaje: 0,
      toleranciaTotalPorcentaje: 0,
    });
    await em().flush();
    return true;
  },
};
