import type { FilterQuery } from '@mikro-orm/mysql';
import { em } from '../../shared/db/orm';
import { diaEnArgentina } from '../../shared/fecha';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { Categoria } from '../categorias/categoria.entity';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { Producto, TipoProducto } from '../productos/producto.entity';
import { AplicableA, Descuento, TipoDescuento } from './descuento.entity';
import { ERRORES } from './descuentos.errors';
import { estadoDeDescuento } from './descuentos.mapper';
import type {
  DescuentoAltaDto,
  DescuentoEdicionDto,
  DescuentoPaginaDto,
  EstadoDescuento,
  LiquidacionAltaDto,
} from './descuentos.schemas';

/** Relaciones que necesita el mapper: el nombre del alcance. */
const POPULATE = ['categoria', 'producto', 'variante.producto'] as const;

/** Condición de cada estado derivado (decisiones de implementación, DESCUENTO). */
function whereDeEstado(estado: EstadoDescuento, hoy: string): FilterQuery<Descuento> {
  switch (estado) {
    case 'CANCELADO':
      return { fechaCancelacion: { $ne: null } };
    case 'PROGRAMADO':
      return { fechaCancelacion: null, fechaInicio: { $gt: hoy } };
    case 'FINALIZADO':
      return { fechaCancelacion: null, fechaFin: { $lt: hoy } };
    case 'VIGENTE':
      return { fechaCancelacion: null, fechaInicio: { $lte: hoy }, fechaFin: { $gte: hoy } };
  }
}

/** Un servicio no se vende (decisiones de implementación, LINEA_VENTA): no admite descuentos. */
function rechazarServicio(producto: Producto, campo: 'productoId' | 'varianteId'): void {
  if (producto.tipo === TipoProducto.SERVICIO) throw new ApiError(ERRORES.SERVICIO, { campo });
}

/** Busca la relación que indica el alcance; las demás quedan nulas. Un id inexistente responde 404. */
async function alcanceDe(dto: DescuentoAltaDto) {
  const categoria = dto.categoriaId === null ? null : await buscarOFallar(Categoria, dto.categoriaId);
  const producto = dto.productoId === null ? null : await buscarOFallar(Producto, dto.productoId);
  if (producto) rechazarServicio(producto, 'productoId');
  const variante =
    dto.varianteId === null
      ? null
      : await buscarOFallar(ProductoVariante, dto.varianteId, { populate: ['producto'] });
  if (variante) rechazarServicio(variante.producto, 'varianteId');
  return { categoria, producto, variante };
}

/** No se programa un descuento que ya terminó: su fecha de fin es hoy o posterior. */
function validarFechaFin(dto: { fechaFin: string }, hoy: string): void {
  if (dto.fechaFin < hoy) throw new ApiError(ERRORES.FECHA_FIN_PASADA, { campo: 'fechaFin' });
}

/** Un descuento cancelado o finalizado queda como registro histórico: no se edita ni se cancela. */
function validarModificable(descuento: Descuento, hoy: string): void {
  const estado = estadoDeDescuento(descuento, hoy);
  if (estado === 'CANCELADO') throw new ApiError(ERRORES.CANCELADO);
  if (estado === 'FINALIZADO') throw new ApiError(ERRORES.FINALIZADO);
}

function camposDe(dto: DescuentoAltaDto) {
  return {
    nombre: dto.nombre,
    tipoDescuento: dto.tipoDescuento,
    valor: dto.valor,
    aplicableA: dto.aplicableA,
    fechaInicio: dto.fechaInicio,
    fechaFin: dto.fechaFin,
    cantidadMinimaCompra: dto.cantidadMinimaCompra,
  };
}

/**
 * Promociones (modelo de dominio, DESCUENTO; decisiones de implementación, DESCUENTO): alta, edición y cancelación, sin
 * baja. Qué descuento rige para una línea de venta lo resuelve `descuentos.proveedor.ts`.
 */
export const descuentosService = {
  listar(query: DescuentoPaginaDto) {
    const where: FilterQuery<Descuento> = {};
    if (query.aplicableA !== undefined) where.aplicableA = query.aplicableA;
    if (query.estado !== undefined) Object.assign(where, whereDeEstado(query.estado, diaEnArgentina()));
    return paginar(em(), Descuento, query, { buscarEn: ['nombre'], where, populate: [...POPULATE] });
  },

  obtener(id: number) {
    return buscarOFallar(Descuento, id, { populate: [...POPULATE] });
  },

  async crear(dto: DescuentoAltaDto) {
    validarFechaFin(dto, diaEnArgentina());
    const alcance = await alcanceDe(dto);
    const descuento = em().create(Descuento, { ...camposDe(dto), ...alcance, fechaCancelacion: null });
    await em().flush();
    return this.obtener(descuento.id);
  },

  async actualizar(id: number, dto: DescuentoEdicionDto) {
    const hoy = diaEnArgentina();
    const descuento = await this.obtener(id);
    validarModificable(descuento, hoy);
    validarFechaFin(dto, hoy);
    em().assign(descuento, { ...camposDe(dto), ...(await alcanceDe(dto)) });
    await em().flush();
    return this.obtener(id);
  },

  /** El descuento deja de regir en el acto. La cancelación no se revierte. */
  async cancelar(id: number) {
    const hoy = diaEnArgentina();
    const descuento = await this.obtener(id);
    validarModificable(descuento, hoy);
    descuento.fechaCancelacion = hoy;
    await em().flush();
    return descuento;
  },

  /**
   * Promoción de liquidación (CUU8.2; decisiones de implementación, DESCUENTO): un descuento por variante, con el mismo
   * nombre, porcentaje y vigencia, desde la primera unidad. Se crean todos o ninguno. Una variante inexistente responde
   * 404 y la de un servicio, 409.
   */
  async liquidar(dto: LiquidacionAltaDto) {
    validarFechaFin(dto, diaEnArgentina());
    const ids = await em().transactional(async () => {
      const variantes = await em().find(ProductoVariante, { id: { $in: dto.varianteIds } }, { populate: ['producto'] });
      const porId = new Map(variantes.map((variante) => [variante.id, variante]));
      const descuentos: Descuento[] = [];
      for (const varianteId of dto.varianteIds) {
        const variante = porId.get(varianteId) ?? (await buscarOFallar(ProductoVariante, varianteId));
        if (variante.producto.tipo === TipoProducto.SERVICIO) {
          throw new ApiError(ERRORES.SERVICIO, { campo: 'varianteIds' });
        }
        descuentos.push(
          em().create(Descuento, {
            nombre: dto.nombre,
            tipoDescuento: TipoDescuento.PORCENTAJE,
            valor: dto.porcentaje,
            aplicableA: AplicableA.PRODUCTO_VARIANTE,
            categoria: null,
            producto: null,
            variante,
            fechaInicio: dto.fechaInicio,
            fechaFin: dto.fechaFin,
            cantidadMinimaCompra: 1,
            fechaCancelacion: null,
          }),
        );
      }
      await em().flush();
      return descuentos.map((descuento) => descuento.id);
    });
    return em().find(Descuento, { id: { $in: ids } }, { populate: [...POPULATE], orderBy: { id: 'asc' } });
  },
};
