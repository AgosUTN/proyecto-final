import { LockMode, type FilterQuery } from '@mikro-orm/mysql';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { notificarCambioDeStock } from '../../shared/db/eventos-stock';
import { em } from '../../shared/db/orm';
import { ordenesCompraService } from '../ordenes-compra/ordenes-compra.service';
import { cantidadesReservadas } from '../pedidos/pedidos.reservas';
import { ApiError } from '../../shared/http/api-error';
import { escaparLike, paginar } from '../../shared/http/paginacion';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { TipoProducto } from '../productos/producto.entity';
import { preciosVigentes } from '../productos/productos.precios';
import { Usuario } from '../usuarios/usuario.entity';
import type { LineaRecepcion } from '../recepciones/linea-recepcion.entity';
import { EstadoVenta } from '../ventas/venta.entity';
import type { LineaVenta } from '../ventas/linea-venta.entity';
import { MovimientoStock, TipoMovimientoStock } from './movimiento-stock.entity';
import { StockDisponible } from './stock-disponible.entity';
import { ERRORES } from './stock.errors';
import type { AjusteStockDto, MovimientoPaginaDto, StockPaginaDto } from './stock.schemas';

/** Nivel de stock de un producto, según la suma del stock disponible de sus variantes. */
export type NivelStock = 'BAJO' | 'SIN_STOCK';

/** Movimiento que registra otro módulo (ventas, compras, devoluciones) o el ajuste manual. */
export interface DatosMovimiento {
  variante: ProductoVariante;
  tipo: TipoMovimientoStock;
  /** Con el signo que corresponde al tipo (RNS-MOV-06). */
  cantidad: number;
  motivo?: string | null;
  /** Línea de venta que origina el movimiento: la venta o su reversión (RNS-VMO-01/04). */
  lineaVenta?: LineaVenta | null;
  /** Línea de recepción que origina una entrada de compra. */
  lineaRecepcion?: LineaRecepcion | null;
}

/** Variante con el total de stock de su producto, para calcular su nivel. */
export interface VarianteConTotal {
  variante: ProductoVariante;
  totalProducto: number;
  /** Precio de venta vigente del producto, en centavos; `null` si todavía no rige ninguno. */
  precioVigente: number | null;
  /** Pedido a proveedores y todavía no recibido (RNS-MOV-07). */
  pendiente: number;
  /** Vendido en ventas completadas cuyo pedido todavía no se despachó (RNS-MOV-07). */
  reservada: number;
  /** Unidades de la variante en ventas pendientes de pago, que todavía no descontaron el stock. */
  pendientePago: number;
}

export interface DetalleStock extends VarianteConTotal {
  ultimosMovimientos: MovimientoStock[];
}

const POBLAR_VARIANTE = ['producto', 'producto.categoria', 'stock'] as const;
const POBLAR_MOVIMIENTO = ['variante', 'variante.producto', 'usuario', 'lineaVenta'] as const;

/** RNS-MOV-06: signo de la cantidad según el tipo. El ajuste de inventario admite ambos, nunca 0. */
const SIGNO: Record<TipoMovimientoStock, 1 | -1 | 0> = {
  [TipoMovimientoStock.ENTRADA_COMPRA]: 1,
  [TipoMovimientoStock.DEVOLUCION]: 1,
  [TipoMovimientoStock.REVERSION_VENTA]: 1,
  [TipoMovimientoStock.VENTA_MOSTRADOR]: -1,
  [TipoMovimientoStock.VENTA_ML]: -1,
  [TipoMovimientoStock.VENTA_ECOMMERCE]: -1,
  [TipoMovimientoStock.VENTA_REDES_SOCIALES]: -1,
  [TipoMovimientoStock.VENTA_MAYORISTA]: -1,
  [TipoMovimientoStock.PERDIDA]: -1,
  [TipoMovimientoStock.AJUSTE_INVENTARIO]: 0,
};

/** Stock de la variante bloqueado hasta el fin de la transacción, para que dos operaciones no se pisen (sección 7.3). */
function bloquear(varianteId: number): Promise<StockDisponible> {
  return em().findOneOrFail(
    StockDisponible,
    { variante: varianteId },
    { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
  );
}

/** Aplica un movimiento sobre un stock ya bloqueado. */
function aplicar(stock: StockDisponible, datos: DatosMovimiento): MovimientoStock {
  const signo = SIGNO[datos.tipo];
  if (datos.cantidad === 0 || (signo !== 0 && Math.sign(datos.cantidad) !== signo)) {
    // Error de programación de quien registra el movimiento, no del usuario
    throw new Error(`Cantidad ${datos.cantidad} incompatible con el tipo de movimiento ${datos.tipo} (RNS-MOV-06).`);
  }
  // RNS-MOV-02: el stock disponible nunca es negativo
  if (stock.cantidadDisponible + datos.cantidad < 0) throw new ApiError(ERRORES.NEGATIVO, { campo: 'cantidad' });

  // RNS-MOV-01: el movimiento actualiza el stock disponible
  stock.cantidadDisponible += datos.cantidad;
  stock.ultimaActualizacion = new Date();

  // RNS-MOV-04: queda registrado quién lo generó, si hay una sesión
  const usuarioId = contextoSesion.usuarioId();
  return em().create(MovimientoStock, {
    tipo: datos.tipo,
    cantidad: datos.cantidad,
    motivo: datos.motivo ?? null,
    variante: em().getReference(ProductoVariante, datos.variante.id),
    usuario: usuarioId === null ? null : em().getReference(Usuario, usuarioId),
    lineaVenta: datos.lineaVenta ?? null,
    lineaRecepcion: datos.lineaRecepcion ?? null,
  });
}

/**
 * Unidades de cada variante en ventas pendientes de pago (decisiones de implementación, STOCK_DISPONIBLE). Es un dato
 * informativo: la venta pendiente no reserva stock (RNS-VMO-01).
 */
async function pendientesDePago(varianteIds: readonly number[]): Promise<Map<number, number>> {
  if (varianteIds.length === 0) return new Map();
  const filas = (await em()
    .getConnection()
    .execute(
      `select l.variante_id as variante, sum(l.cantidad) as unidades
         from linea_venta l
         join venta v on v.id = l.venta_id and v.estado = ?
        where l.quitada = false and l.variante_id in (${varianteIds.map(() => '?').join(', ')})
        group by l.variante_id`,
      [EstadoVenta.PENDIENTE, ...varianteIds],
    )) as { variante: number; unidades: string | number }[];
  return new Map(filas.map((f) => [Number(f.variante), Number(f.unidades)]));
}

/**
 * Variante de un bien (404 si no existe o es de un servicio): la de un servicio no tiene stock ni movimientos
 * (decisiones de implementación, STOCK_DISPONIBLE), y no se consulta ni se ajusta.
 */
function varianteConStock<P extends string = never>(varianteId: number, populate?: readonly P[]) {
  return em().findOneOrFail(
    ProductoVariante,
    { id: varianteId, producto: { tipo: TipoProducto.BIEN } },
    { populate: populate as never, refresh: true },
  );
}

/** Total de stock disponible de cada producto, sumando todas sus variantes. */
async function totalesPorProducto(productoIds: number[]): Promise<Map<number, number>> {
  if (productoIds.length === 0) return new Map();
  const filas: { id: number; total: number | string }[] = await em()
    .getConnection()
    .execute(
      `select v.producto_id as id, coalesce(sum(s.cantidad_disponible), 0) as total
       from producto_variante v
       left join stock_disponible s on s.variante_id = v.id
      where v.producto_id in (${productoIds.map(() => '?').join(', ')})
      group by v.producto_id`,
      productoIds,
    );
  return new Map(filas.map((fila) => [Number(fila.id), Number(fila.total)]));
}

/**
 * Stock por variante, movimientos (RNS-MOV-01 a 09) y ajuste manual (CUU9.5). Es el único lugar que modifica el stock:
 * los demás módulos registran sus movimientos con `registrarMovimiento` (convenciones, sección 2.4).
 */
export const stockService = {
  /**
   * RNS-MOV-09: crea el stock de una variante nueva, en 0. El stock entra por compras o ajustes, nunca por el alta. Queda
   * registrado en el EntityManager en uso; lo guarda el flush de quien lo llama.
   */
  crearParaVariante(variante: ProductoVariante): StockDisponible {
    return em().create(StockDisponible, { variante });
  },

  /**
   * Ids de los bienes con stock bajo (la suma de sus variantes es menor que su stock mínimo) o sin stock (la suma es
   * 0). Lo usan los listados de productos y de stock para filtrar. Los servicios no tienen stock y no figuran.
   */
  async productosPorNivel(nivel: NivelStock): Promise<number[]> {
    const condicion = nivel === 'BAJO' ? '< p.stock_minimo' : '= 0';
    const filas: { id: number }[] = await em()
      .getConnection()
      .execute(
        `select p.id from producto p
         left join producto_variante v on v.producto_id = p.id
         left join stock_disponible s on s.variante_id = v.id
       where p.tipo = ?
       group by p.id, p.stock_minimo
       having coalesce(sum(s.cantidad_disponible), 0) ${condicion}`,
        [TipoProducto.BIEN],
      );
    return filas.map((fila) => Number(fila.id));
  },

  /** Elimina el stock de las variantes que se eliminan. Lo confirma el flush de quien lo llama. */
  async eliminarDeVariantes(variantes: ProductoVariante[]): Promise<void> {
    if (variantes.length === 0) return;
    const stocks = await em().find(StockDisponible, {
      variante: { $in: variantes },
    });
    for (const stock of stocks) em().remove(stock);
  },

  /**
   * Registra un movimiento y actualiza el stock disponible, con la fila bloqueada (RNS-MOV-01, 02, 04 y 06). Si quien lo
   * llama ya está dentro de una transacción, participa de ella.
   */
  registrarMovimiento(datos: DatosMovimiento): Promise<MovimientoStock> {
    return em().transactional(async () => {
      const movimiento = aplicar(await bloquear(datos.variante.id), datos);
      await notificarCambioDeStock([datos.variante.id]);
      return movimiento;
    });
  },

  /**
   * Stock por variante, con el total de su producto para calcular el nivel. Solo las variantes de bienes: un servicio no
   * tiene stock (decisiones de implementación, PRODUCTO). Es también la búsqueda de variantes de las ventas.
   */
  async listar(query: StockPaginaDto) {
    const condiciones: FilterQuery<ProductoVariante>[] = [{ producto: { tipo: TipoProducto.BIEN } }];
    if (query.activo !== undefined) condiciones.push({ activo: query.activo });
    if (query.varianteIds) condiciones.push({ id: { $in: query.varianteIds } });
    if (query.categoriaId !== undefined) condiciones.push({ producto: { categoria: query.categoriaId } });
    if (query.nivel === 'SIN_STOCK') condiciones.push({ stock: { cantidadDisponible: 0 } });
    if (query.nivel === 'BAJO') {
      const productos = await stockService.productosPorNivel('BAJO');
      condiciones.push({
        producto: { $in: productos },
        stock: { cantidadDisponible: { $gt: 0 } },
      });
    }
    if (query.q) {
      const patron = `%${escaparLike(query.q)}%`;
      condiciones.push({
        $or: [
          { codigoSku: { $like: patron } },
          { producto: { nombre: { $like: patron } } },
          { producto: { codigoInterno: { $like: patron } } },
        ],
      });
    }

    const pagina = await paginar(em(), ProductoVariante, query, {
      where: { $and: condiciones } as FilterQuery<ProductoVariante>,
      populate: [...POBLAR_VARIANTE],
      ordenes: {
        producto: (direccion) => ({
          producto: { nombre: direccion },
          codigoSku: direccion,
        }),
        sku: (direccion) => ({ codigoSku: direccion }),
        disponible: (direccion) => ({
          stock: { cantidadDisponible: direccion },
        }),
      },
    });
    const productos = [...new Set(pagina.datos.map((v) => v.producto.id))];
    const totales = await totalesPorProducto(productos);
    const precios = await preciosVigentes(productos);
    const ids = pagina.datos.map((variante) => variante.id);
    const pendientes = await ordenesCompraService.cantidadesPendientes(ids);
    const reservadas = await cantidadesReservadas(ids);
    const pendientesPago = await pendientesDePago(ids);
    return {
      ...pagina,
      datos: pagina.datos.map((variante): VarianteConTotal => ({
        variante,
        totalProducto: totales.get(variante.producto.id) ?? 0,
        precioVigente: precios.get(variante.producto.id) ?? null,
        pendiente: pendientes.get(variante.id) ?? 0,
        reservada: reservadas.get(variante.id) ?? 0,
        pendientePago: pendientesPago.get(variante.id) ?? 0,
      })),
    };
  },

  /** Cifras para la bajada del listado, con el mismo criterio de nivel que el filtro. Solo cuenta las variantes de bienes. */
  async resumen() {
    const [fila] = (await em()
      .getConnection()
      .execute(
        `select count(*) as variantes,
              count(distinct v.producto_id) as productos,
              coalesce(sum(case when coalesce(s.cantidad_disponible, 0) = 0 then 1 else 0 end), 0) as sin_stock,
              coalesce(sum(case when coalesce(s.cantidad_disponible, 0) > 0 and t.total < p.stock_minimo
                                then 1 else 0 end), 0) as bajo_minimo
         from producto_variante v
         join producto p on p.id = v.producto_id and p.tipo = ?
         left join stock_disponible s on s.variante_id = v.id
         join (select v2.producto_id, coalesce(sum(s2.cantidad_disponible), 0) as total
                 from producto_variante v2
                 left join stock_disponible s2 on s2.variante_id = v2.id
                group by v2.producto_id) t on t.producto_id = v.producto_id`,
        [TipoProducto.BIEN],
      )) as Record<string, number | string>[];
    return {
      variantes: Number(fila?.['variantes'] ?? 0),
      productos: Number(fila?.['productos'] ?? 0),
      sinStock: Number(fila?.['sin_stock'] ?? 0),
      bajoMinimo: Number(fila?.['bajo_minimo'] ?? 0),
    };
  },

  /**
   * Stock de una variante con el precio vigente de su producto (CUU1.1) y sus últimos 10 movimientos. La de un servicio
   * responde 404.
   */
  async obtener(varianteId: number): Promise<DetalleStock> {
    // refresh: el ajuste pudo cambiar el stock en la transacción, fuera del EntityManager de la request
    const variante = await varianteConStock(varianteId, POBLAR_VARIANTE);
    const totales = await totalesPorProducto([variante.producto.id]);
    const precios = await preciosVigentes([variante.producto.id]);
    const pendientes = await ordenesCompraService.cantidadesPendientes([variante.id]);
    const reservadas = await cantidadesReservadas([variante.id]);
    const pendientesPago = await pendientesDePago([variante.id]);
    const ultimosMovimientos = await em().find(
      MovimientoStock,
      { variante: varianteId },
      {
        populate: [...POBLAR_MOVIMIENTO],
        orderBy: [{ fechaMovimiento: 'desc' }, { id: 'desc' }],
        limit: 10,
      },
    );
    return {
      variante,
      totalProducto: totales.get(variante.producto.id) ?? 0,
      precioVigente: precios.get(variante.producto.id) ?? null,
      pendiente: pendientes.get(variante.id) ?? 0,
      reservada: reservadas.get(variante.id) ?? 0,
      pendientePago: pendientesPago.get(variante.id) ?? 0,
      ultimosMovimientos,
    };
  },

  movimientos(query: MovimientoPaginaDto) {
    const where: FilterQuery<MovimientoStock> = {};
    if (query.varianteId !== undefined) where.variante = query.varianteId;
    if (query.tipo !== undefined) where.tipo = query.tipo;
    if (query.usuarioId !== undefined) where.usuario = query.usuarioId;
    if (query.ventaId !== undefined) where.lineaVenta = { venta: query.ventaId };
    if (query.desde || query.hasta) {
      where.fechaMovimiento = {
        ...(query.desde && { $gte: query.desde }),
        ...(query.hasta && { $lt: query.hasta }),
      };
    }
    if (query.q) {
      const patron = `%${escaparLike(query.q)}%`;
      where.$or = [
        { motivo: { $like: patron } },
        { variante: { codigoSku: { $like: patron } } },
        { variante: { producto: { nombre: { $like: patron } } } },
      ];
    }
    return paginar(em(), MovimientoStock, query, {
      where,
      populate: [...POBLAR_MOVIMIENTO],
      ordenes: { fecha: (direccion) => ({ fechaMovimiento: direccion }) },
    });
  },

  /**
   * Ajuste manual (CUU9.5): un ajuste de inventario por diferencia o por cantidad contada, o una pérdida, siempre con
   * motivo (RNS-MOV-03). La cantidad contada se convierte en diferencia con el stock bloqueado, para que no quede
   * desfasada si el stock cambió desde la consulta. La variante de un servicio no tiene stock y responde 404.
   */
  async ajustar(varianteId: number, dto: AjusteStockDto): Promise<DetalleStock> {
    const variante = await varianteConStock(varianteId);
    await em().transactional(async () => {
      const stock = await bloquear(varianteId);
      let cantidad = dto.cantidad;
      if (dto.modo === 'CONTEO') {
        cantidad = dto.cantidad - stock.cantidadDisponible;
        if (cantidad === 0) throw new ApiError(ERRORES.SIN_DIFERENCIA, { campo: 'cantidad' });
      } else if (dto.tipo === TipoMovimientoStock.PERDIDA) {
        // En la pérdida se informan las unidades perdidas: se descuentan
        cantidad = -dto.cantidad;
      }
      aplicar(stock, {
        variante,
        tipo: dto.tipo,
        cantidad,
        motivo: dto.motivo,
      });
      await notificarCambioDeStock([varianteId]);
    });
    return stockService.obtener(varianteId);
  },
};
