import type { FilterQuery } from '@mikro-orm/mysql';
import { dinero } from '../../shared/dinero';
import { em } from '../../shared/db/orm';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { Categoria } from '../categorias/categoria.entity';
import { Proveedor } from '../proveedores/proveedor.entity';
import { stockService } from '../stock/stock.service';
import { ProductoCosto } from './producto-costo.entity';
import { ProductoPrecio } from './producto-precio.entity';
import { ProductoVariante } from './producto-variante.entity';
import { Producto } from './producto.entity';
import { ERRORES } from './productos.errors';
import type {
  ProductoAltaDto,
  ProductoCambioCategoriaDto,
  ProductoEdicionDto,
  ProductoPaginaDto,
  RegistroVigenciaDto,
} from './productos.schemas';
import { claveCombinacion, generarSku, type AtributosVariante } from './productos.sku';

export type TipoBaja = 'fisica' | 'logica';

/** Relaciones que necesita el mapper. */
const POBLAR_FILA = ['categoria', 'precios', 'variantes', 'variantes.stock'] as const;
const POBLAR_DETALLE = [...POBLAR_FILA, 'costos', 'proveedores'] as const;

/** Las columnas `datetime` guardan segundos: los instantes se comparan y se guardan sin milisegundos. */
function sinMilisegundos(fecha: Date): Date {
  const copia = new Date(fecha);
  copia.setMilliseconds(0);
  return copia;
}

/** Atributo guardado: sin espacios de más; vacío, nulo. */
function atributo(valor: string | null | undefined): string | null {
  const limpio = valor?.trim();
  return limpio ? limpio : null;
}

/** RNS-STK-10: el código interno identifica al producto. */
async function validarCodigoUnico(codigoInterno: string): Promise<void> {
  if ((await em().count(Producto, { codigoInterno })) > 0) {
    throw new ApiError(ERRORES.CODIGO_DUPLICADO, { campo: 'codigoInterno' });
  }
}

/** RNS-CAT-05/06/07: la categoría existe (404 si no), está activa y es hoja (no tiene subcategorías). */
async function categoriaAsignable(categoriaId: number): Promise<Categoria> {
  const categoria = await buscarOFallar(Categoria, categoriaId);
  if (!categoria.activo) throw new ApiError(ERRORES.CATEGORIA_INACTIVA, { campo: 'categoriaId' });
  if ((await em().count(Categoria, { padre: categoria })) > 0) {
    throw new ApiError(ERRORES.CATEGORIA_NO_HOJA, { campo: 'categoriaId' });
  }
  return categoria;
}

/**
 * RNS-OC-10: uno o más proveedores existentes (404 si alguno no existe). Solo se asignan proveedores activos; uno que
 * ya estaba asignado se conserva aunque se haya desactivado después.
 */
async function proveedoresAsignables(ids: number[], yaAsignados = new Set<number>()): Promise<Proveedor[]> {
  const unicos = [...new Set(ids)];
  const proveedores = await em().find(Proveedor, { id: { $in: unicos } });
  if (proveedores.length !== unicos.length) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
  if (proveedores.some((p) => !p.activo && !yaAsignados.has(p.id))) {
    throw new ApiError(ERRORES.PROVEEDOR_INACTIVO, { campo: 'proveedorIds' });
  }
  return proveedores;
}

/**
 * RNS-STK-11 a 14 y CUU9.4 (camino 1.a): SKU de cada variante y control de combinaciones y SKU repetidos dentro del
 * producto. El error apunta a la variante (`variantes.<i>`).
 */
function prepararSkus(codigoInterno: string, variantes: AtributosVariante[], porCapacidad: boolean): string[] {
  const combinaciones = new Set<string>();
  const skus: string[] = [];
  variantes.forEach((variante, i) => {
    const sku = generarSku(codigoInterno, variante, porCapacidad);
    if (sku === null) throw new ApiError(ERRORES.TAMANIO_SIN_CAPACIDAD, { campo: `variantes.${i}.tamanio` });
    const clave = claveCombinacion(variante);
    if (combinaciones.has(clave)) throw new ApiError(ERRORES.VARIANTE_DUPLICADA, { campo: `variantes.${i}` });
    if (skus.includes(sku)) throw new ApiError(ERRORES.SKU_DUPLICADO, { campo: `variantes.${i}` });
    combinaciones.add(clave);
    skus.push(sku);
  });
  return skus;
}

/** RNS-STK-11: el SKU es único entre todas las variantes, salvo las del propio producto que se reemplazan. */
async function validarSkusUnicos(skus: string[], exceptoIds: number[] = []): Promise<void> {
  const where: FilterQuery<ProductoVariante> = { codigoSku: { $in: skus } };
  if (exceptoIds.length) where.id = { $nin: exceptoIds };
  const existente = await em().findOne(ProductoVariante, where);
  if (existente) {
    throw new ApiError(ERRORES.SKU_DUPLICADO, { campo: `variantes.${skus.indexOf(existente.codigoSku)}` });
  }
}

/** Datos de una variante listos para guardar. */
function datosVariante(variante: ProductoAltaDto['variantes'][number], codigoSku: string) {
  return {
    codigoSku,
    color: atributo(variante.color),
    material: atributo(variante.material),
    tamanio: atributo(variante.tamanio),
    altoCm: variante.altoCm,
    anchoCm: variante.anchoCm,
    largoCm: variante.largoCm,
  };
}

/** Crea una variante con su stock en 0 (RNS-MOV-09). */
function crearVariante(producto: Producto, datos: ReturnType<typeof datosVariante>, esPrincipal: boolean): void {
  const variante = em().create(ProductoVariante, { ...datos, producto, esPrincipal });
  stockService.crearParaVariante(variante);
}

/**
 * Producto utilizado (modelo de dominio, PRODUCTO, «Baja»): referenciado por una venta, una compra o un movimiento de
 * stock. Punto de control: cuando existan esos módulos, consultar a sus servicios.
 */
/** Productos de una acción masiva; si alguno no existe, 404 sin cambiar ninguno. */
async function productosSeleccionados(ids: number[]): Promise<Producto[]> {
  const unicos = [...new Set(ids)];
  const productos = await em().find(Producto, { id: { $in: unicos } });
  if (productos.length !== unicos.length) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
  return productos;
}

async function estaUtilizado(_producto: Producto): Promise<boolean> {
  return false;
}

/**
 * Variante utilizada: referenciada por una venta, una compra o un movimiento de stock. Mientras lo esté, no se elimina.
 * Punto de control: cuando existan esos módulos, consultar a sus servicios.
 */
async function varianteUtilizada(_variante: ProductoVariante): Promise<boolean> {
  return false;
}

/** CRUD de productos con sus variantes, y registro de precios y costos con vigencia. */
export const productosService = {
  async listar(query: ProductoPaginaDto) {
    const where: FilterQuery<Producto> = {};
    if (query.stock !== undefined) where.id = { $in: await stockService.productosPorNivel(query.stock) };
    if (query.activo !== undefined) where.activo = query.activo;
    if (query.categoriaId !== undefined) where.categoria = query.categoriaId;
    if (query.proveedorId !== undefined) where.proveedores = query.proveedorId;
    return paginar(em(), Producto, query, {
      buscarEn: ['nombre', 'codigoInterno'],
      where,
      populate: [...POBLAR_FILA],
    });
  },

  obtener(id: number): Promise<Producto> {
    return buscarOFallar(Producto, id, { populate: [...POBLAR_DETALLE] });
  },

  /** Alta con sus variantes (RNS-STK-01/02), su precio y su costo iniciales, vigentes desde el alta. */
  async crear(dto: ProductoAltaDto): Promise<Producto> {
    const id = await em().transactional(async () => {
      await validarCodigoUnico(dto.codigoInterno);
      const categoria = await categoriaAsignable(dto.categoriaId);
      const proveedores = await proveedoresAsignables(dto.proveedorIds);
      const skus = prepararSkus(dto.codigoInterno, dto.variantes, dto.tamanioPorCapacidad);
      await validarSkusUnicos(skus);

      const producto = em().create(Producto, {
        nombre: dto.nombre,
        descripcion: dto.descripcion,
        stockMinimo: dto.stockMinimo,
        codigoInterno: dto.codigoInterno,
        pesoUnitario: dto.pesoUnitario,
        tamanioPorCapacidad: dto.tamanioPorCapacidad,
        categoria,
      });
      producto.proveedores.set(proveedores);
      // RNS-STK-02: la primera variante es la principal
      dto.variantes.forEach((variante, i) => crearVariante(producto, datosVariante(variante, skus[i]!), i === 0));

      const ahora = sinMilisegundos(new Date());
      em().create(ProductoPrecio, { producto, precioDesde: ahora, valor: dinero.redondear(dto.precio) });
      em().create(ProductoCosto, { producto, fechaDesde: ahora, valor: dinero.redondear(dto.costo) });
      await em().flush();
      return producto.id;
    });
    return this.obtener(id);
  },

  /**
   * Edición completa. Las variantes con `id` se actualizan (y se recalcula su SKU), las nuevas se crean con su stock y
   * las que no se envían se eliminan, salvo la principal (RNS-STK-02).
   */
  async actualizar(id: number, dto: ProductoEdicionDto): Promise<Producto> {
    await em().transactional(async () => {
      const producto = await buscarOFallar(Producto, id, { populate: ['variantes', 'proveedores', 'categoria'] });
      const categoria =
        dto.categoriaId === producto.categoria.id ? producto.categoria : await categoriaAsignable(dto.categoriaId);
      const asignados = new Set(producto.proveedores.getItems().map((p) => p.id));
      const proveedores = await proveedoresAsignables(dto.proveedorIds, asignados);

      const existentes = new Map(producto.variantes.getItems().map((v) => [v.id, v]));
      const enviadas = new Set<number>();
      for (const variante of dto.variantes) {
        if (variante.id === undefined) continue;
        if (!existentes.has(variante.id) || enviadas.has(variante.id)) {
          throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
        }
        enviadas.add(variante.id);
      }
      const eliminadas = [...existentes.values()].filter((v) => !enviadas.has(v.id));
      if (eliminadas.some((v) => v.esPrincipal)) throw new ApiError(ERRORES.VARIANTE_PRINCIPAL, { campo: 'variantes' });
      for (const variante of eliminadas) {
        if (await varianteUtilizada(variante)) throw new ApiError(ERRORES_GENERALES.EN_USO);
      }

      const skus = prepararSkus(producto.codigoInterno, dto.variantes, dto.tamanioPorCapacidad);
      await validarSkusUnicos(skus, [...existentes.keys()]);

      producto.nombre = dto.nombre;
      producto.descripcion = dto.descripcion;
      producto.stockMinimo = dto.stockMinimo;
      producto.pesoUnitario = dto.pesoUnitario;
      producto.tamanioPorCapacidad = dto.tamanioPorCapacidad;
      producto.categoria = categoria;
      producto.proveedores.set(proveedores);

      await stockService.eliminarDeVariantes(eliminadas);
      for (const variante of eliminadas) producto.variantes.remove(variante);
      dto.variantes.forEach((variante, i) => {
        const datos = datosVariante(variante, skus[i]!);
        const existente = variante.id === undefined ? undefined : existentes.get(variante.id);
        if (existente) Object.assign(existente, datos);
        else crearVariante(producto, datos, false);
      });
      await em().flush();
    });
    em().clear();
    return this.obtener(id);
  },

  /** CUU9.2: nuevo precio con su fecha de vigencia, conservando el historial. No se repite una fecha. */
  async registrarPrecio(id: number, dto: RegistroVigenciaDto): Promise<Producto> {
    const producto = await buscarOFallar(Producto, id);
    const desde = sinMilisegundos(new Date(dto.desde));
    if ((await em().count(ProductoPrecio, { producto, precioDesde: desde })) > 0) {
      throw new ApiError(ERRORES.VIGENCIA_DUPLICADA, { campo: 'desde' });
    }
    em().create(ProductoPrecio, { producto, precioDesde: desde, valor: dinero.redondear(dto.valor) });
    await em().flush();
    em().clear();
    return this.obtener(id);
  },

  /** RNS-STK-15/18: nuevo costo con su fecha de vigencia, conservando el historial. No se repite una fecha. */
  async registrarCosto(id: number, dto: RegistroVigenciaDto): Promise<Producto> {
    const producto = await buscarOFallar(Producto, id);
    const desde = sinMilisegundos(new Date(dto.desde));
    if ((await em().count(ProductoCosto, { producto, fechaDesde: desde })) > 0) {
      throw new ApiError(ERRORES.VIGENCIA_DUPLICADA, { campo: 'desde' });
    }
    em().create(ProductoCosto, { producto, fechaDesde: desde, valor: dinero.redondear(dto.valor) });
    await em().flush();
    em().clear();
    return this.obtener(id);
  },

  /** Baja según la sección 7.2: física con sus variantes, precios, costos y stock; lógica si está utilizado. */
  async eliminar(id: number): Promise<TipoBaja> {
    const producto = await buscarOFallar(Producto, id, { populate: ['variantes', 'precios', 'costos'] });
    if (await estaUtilizado(producto)) {
      producto.activo = false;
      await em().flush();
      return 'logica';
    }
    await em().transactional(async () => {
      await stockService.eliminarDeVariantes(producto.variantes.getItems());
      em().remove(producto);
      await em().flush();
    });
    return 'fisica';
  },

  /** Asigna la misma categoría a varios productos (RNS-CAT-06/07). Devuelve cuántos cambiaron. */
  async cambiarCategoria(dto: ProductoCambioCategoriaDto): Promise<number> {
    return em().transactional(async () => {
      const categoria = await categoriaAsignable(dto.categoriaId);
      const productos = await productosSeleccionados(dto.ids);
      const cambian = productos.filter((p) => p.categoria.id !== categoria.id);
      for (const producto of cambian) producto.categoria = categoria;
      await em().flush();
      return cambian.length;
    });
  },

  /** Desactiva varios productos: dejan de venderse y publicarse. Devuelve cuántos estaban activos. */
  async desactivar(ids: number[]): Promise<number> {
    return em().transactional(async () => {
      const activos = (await productosSeleccionados(ids)).filter((p) => p.activo);
      for (const producto of activos) producto.activo = false;
      await em().flush();
      return activos.length;
    });
  },

  /** Si algún producto usa la categoría (RNS-CAT-10). Lo consulta el módulo de categorías. */
  async categoriaTieneProductos(categoria: Categoria): Promise<boolean> {
    return (await em().count(Producto, { categoria })) > 0;
  },

  /** Si algún producto tiene asignado al proveedor (RNS-OC-10). Lo consulta el módulo de proveedores. */
  async proveedorTieneProductos(proveedor: Proveedor): Promise<boolean> {
    return (await em().count(Producto, { proveedores: proveedor })) > 0;
  },
};
