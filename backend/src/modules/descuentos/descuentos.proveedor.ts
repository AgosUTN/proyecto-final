import { em } from '../../shared/db/orm';
import type { ConsultaDescuento, DescuentoVigente, ProveedorDescuentos } from '../../shared/db/descuentos';
import { montoACentavos } from '../../shared/dinero';
import { diaEnArgentina } from '../../shared/fecha';
import { redondearPorcentaje } from '../../shared/porcentaje';
import { Categoria } from '../categorias/categoria.entity';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { AplicableA, Descuento, TipoDescuento } from './descuento.entity';

/** Ante dos descuentos con el mismo beneficio, rige el de alcance más específico. */
const ESPECIFICIDAD: Record<AplicableA, number> = {
  [AplicableA.TODA_TIENDA]: 0,
  [AplicableA.CATEGORIA]: 1,
  [AplicableA.PRODUCTO]: 2,
  [AplicableA.PRODUCTO_VARIANTE]: 3,
};

/**
 * Porcentaje de la línea que representa el descuento. Un importe fijo se descuenta de cada unidad y se expresa como
 * porcentaje de su precio, hasta 100 (decisiones de implementación, LINEA_VENTA). Sin precio, no corresponde.
 */
function porcentajeDe(descuento: Descuento, precioUnitario: number): number | null {
  if (descuento.tipoDescuento === TipoDescuento.PORCENTAJE) return descuento.valor;
  if (precioUnitario <= 0) return null;
  return redondearPorcentaje(Math.min(100, (montoACentavos(descuento.valor) * 100) / precioUnitario));
}

/** Ids de la categoría y de todas las que la contienen: un descuento de categoría alcanza a sus subcategorías. */
function categoriaYAncestros(categoriaId: number, padres: Map<number, number | null>): Set<number> {
  const ids = new Set<number>();
  for (let id: number | null | undefined = categoriaId; id != null && !ids.has(id); id = padres.get(id)) ids.add(id);
  return ids;
}

function alcanza(descuento: Descuento, variante: ProductoVariante, categorias: Set<number>): boolean {
  switch (descuento.aplicableA) {
    case AplicableA.TODA_TIENDA:
      return true;
    case AplicableA.CATEGORIA:
      return descuento.categoria != null && categorias.has(descuento.categoria.id);
    case AplicableA.PRODUCTO:
      return descuento.producto?.id === variante.producto.id;
    case AplicableA.PRODUCTO_VARIANTE:
      return descuento.variante?.id === variante.id;
  }
}

/**
 * Descuento vigente de cada línea (convenciones, sección 7.10). Rigen los no cancelados cuya vigencia incluye el día de
 * hoy, que alcanzan a la variante y cuya cantidad mínima cubre la de la línea. Si varios la alcanzan, rige el de mayor
 * beneficio, sin sumarse (RNS-DESC-07; decisiones de implementación, DESCUENTO): así se arman las escalas por cantidad.
 */
export const descuentosProveedor: ProveedorDescuentos = {
  modulo: 'descuentos',
  async vigentes(consultas: readonly ConsultaDescuento[]): Promise<(DescuentoVigente | null)[]> {
    const hoy = diaEnArgentina();
    const cantidadMayor = Math.max(...consultas.map((c) => c.cantidad));
    const candidatos = await em().find(Descuento, {
      fechaCancelacion: null,
      fechaInicio: { $lte: hoy },
      fechaFin: { $gte: hoy },
      cantidadMinimaCompra: { $lte: cantidadMayor },
    });
    if (candidatos.length === 0) return consultas.map(() => null);

    const variantes = new Map(
      (
        await em().find(
          ProductoVariante,
          { id: { $in: [...new Set(consultas.map((c) => c.varianteId))] } },
          { populate: ['producto'] },
        )
      ).map((v) => [v.id, v]),
    );
    const padres = candidatos.some((d) => d.aplicableA === AplicableA.CATEGORIA)
      ? new Map((await em().find(Categoria, {})).map((c) => [c.id, c.padre?.id ?? null]))
      : new Map<number, number | null>();

    return consultas.map((consulta) => {
      const variante = variantes.get(consulta.varianteId);
      if (!variante) return null;
      const categorias = categoriaYAncestros(variante.producto.categoria.id, padres);
      let mejor: { descuento: Descuento; porcentaje: number } | null = null;
      for (const descuento of candidatos) {
        if (consulta.cantidad < descuento.cantidadMinimaCompra || !alcanza(descuento, variante, categorias)) continue;
        const porcentaje = porcentajeDe(descuento, consulta.precioUnitario);
        if (porcentaje === null) continue;
        if (
          !mejor ||
          porcentaje > mejor.porcentaje ||
          (porcentaje === mejor.porcentaje &&
            (ESPECIFICIDAD[descuento.aplicableA] > ESPECIFICIDAD[mejor.descuento.aplicableA] ||
              (ESPECIFICIDAD[descuento.aplicableA] === ESPECIFICIDAD[mejor.descuento.aplicableA] &&
                descuento.id > mejor.descuento.id)))
        ) {
          mejor = { descuento, porcentaje };
        }
      }
      return mejor ? { nombre: mejor.descuento.nombre, porcentaje: mejor.porcentaje } : null;
    });
  },
};
