import type { FilterQuery } from "@mikro-orm/mysql";
import { montoACentavos } from "../../shared/dinero";
import { em } from "../../shared/db/orm";
import {
  ejecutarTareasDeProducto,
  prepararEventoDeProducto,
} from "../../shared/db/eventos-producto";
import { estaEnUso } from "../../shared/db/uso";
import { ApiError, ERRORES_GENERALES } from "../../shared/http/api-error";
import { buscarOFallar } from "../../shared/http/buscar-o-fallar";
import { escaparLike, paginar } from "../../shared/http/paginacion";
import { Categoria } from "../categorias/categoria.entity";
import { archivosService } from "../archivos/archivos.service";
import { Proveedor } from "../proveedores/proveedor.entity";
import { stockService } from "../stock/stock.service";
import { ProductoCosto } from "./producto-costo.entity";
import { ProductoPrecio } from "./producto-precio.entity";
import { ProductoVariante } from "./producto-variante.entity";
import { Producto, TipoProducto } from "./producto.entity";
import { ERRORES } from "./productos.errors";
import { FOTOS_POR_VARIANTE, tipoDeImagen } from "./productos.fotos";
import type {
  ProductoAltaBienDto,
  ProductoAltaDto,
  ProductoCambioCategoriaDto,
  ProductoEdicionDto,
  ProductoPaginaDto,
  RegistroVigenciaDto,
} from "./productos.schemas";
import {
  claveCombinacion,
  generarSku,
  type AtributosVariante,
} from "./productos.sku";
import {
  erroresDeTolerancias,
  toleranciasAGuardar,
} from "./productos.tolerancias";
import { VarianteFoto } from "./variante-foto.entity";

export type TipoBaja = "fisica" | "logica";

/** Relaciones que necesita el mapper. */
const POBLAR_FILA = [
  "categoria",
  "precios",
  "variantes",
  "variantes.stock",
  "variantes.fotos",
] as const;
const POBLAR_DETALLE = [...POBLAR_FILA, "costos", "proveedores"] as const;

/** Dirección de una foto servida por la API, cuando el almacenamiento no le da una pública. */
const urlDeFotoEnApi = (id: number) => `/api/productos/fotos/${id}/archivo`;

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
    throw new ApiError(ERRORES.CODIGO_DUPLICADO, { campo: "codigoInterno" });
  }
}

/** RNS-CAT-05/06/07: la categoría existe (404 si no), está activa y es hoja (no tiene subcategorías). */
async function categoriaAsignable(categoriaId: number): Promise<Categoria> {
  const categoria = await buscarOFallar(Categoria, categoriaId);
  if (!categoria.activo)
    throw new ApiError(ERRORES.CATEGORIA_INACTIVA, { campo: "categoriaId" });
  if ((await em().count(Categoria, { padre: categoria })) > 0) {
    throw new ApiError(ERRORES.CATEGORIA_NO_HOJA, { campo: "categoriaId" });
  }
  return categoria;
}

/**
 * RNS-OC-10: uno o más proveedores existentes (404 si alguno no existe). Solo se asignan proveedores activos; uno que
 * ya estaba asignado se conserva aunque se haya desactivado después.
 */
async function proveedoresAsignables(
  ids: number[],
  yaAsignados = new Set<number>(),
): Promise<Proveedor[]> {
  const unicos = [...new Set(ids)];
  const proveedores = await em().find(Proveedor, { id: { $in: unicos } });
  if (proveedores.length !== unicos.length)
    throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
  if (proveedores.some((p) => !p.activo && !yaAsignados.has(p.id))) {
    throw new ApiError(ERRORES.PROVEEDOR_INACTIVO, { campo: "proveedorIds" });
  }
  return proveedores;
}

/**
 * RNS-STK-11 a 14 y CUU9.4 (camino 1.a): SKU de cada variante y control de combinaciones y SKU repetidos dentro del
 * producto. El error apunta a la variante (`variantes.<i>`).
 */
function prepararSkus(
  codigoInterno: string,
  variantes: AtributosVariante[],
  porCapacidad: boolean,
): string[] {
  const combinaciones = new Set<string>();
  const skus: string[] = [];
  variantes.forEach((variante, i) => {
    const sku = generarSku(codigoInterno, variante, porCapacidad);
    if (sku === null)
      throw new ApiError(ERRORES.TAMANIO_SIN_CAPACIDAD, {
        campo: `variantes.${i}.tamanio`,
      });
    const clave = claveCombinacion(variante);
    if (combinaciones.has(clave))
      throw new ApiError(ERRORES.VARIANTE_DUPLICADA, {
        campo: `variantes.${i}`,
      });
    if (skus.includes(sku))
      throw new ApiError(ERRORES.SKU_DUPLICADO, { campo: `variantes.${i}` });
    combinaciones.add(clave);
    skus.push(sku);
  });
  return skus;
}

/**
 * RNS-STK-11: el SKU es único entre todas las variantes, salvo las del propio producto que se reemplazan. El error
 * apunta a la variante; en el alta de un servicio, que no envía variantes, al código interno que forma su SKU.
 */
async function validarSkusUnicos(
  skus: string[],
  exceptoIds: number[] = [],
  campoDe: (indice: number) => string = (indice) => `variantes.${indice}`,
): Promise<void> {
  const where: FilterQuery<ProductoVariante> = { codigoSku: { $in: skus } };
  if (exceptoIds.length) where.id = { $nin: exceptoIds };
  const existente = await em().findOne(ProductoVariante, where);
  if (existente)
    throw new ApiError(ERRORES.SKU_DUPLICADO, {
      campo: campoDe(skus.indexOf(existente.codigoSku)),
    });
}

/**
 * Variante única de un servicio, sin color, material, tamaño ni medidas: su SKU es el código interno (decisiones de
 * implementación, PRODUCTO_VARIANTE).
 */
const VARIANTE_DE_SERVICIO = {
  color: null,
  material: null,
  tamanio: null,
  altoCm: null,
  anchoCm: null,
  largoCm: null,
} as const satisfies ProductoAltaBienDto["variantes"][number];

/**
 * Un servicio conserva en la edición sus datos fijos (decisiones de implementación, PRODUCTO): stock mínimo 0, sin
 * peso ni tamaño por capacidad, y una sola variante sin atributos ni medidas. El esquema de edición no conoce el tipo,
 * por eso se controla aquí.
 */
function validarEdicionDeServicio(dto: ProductoEdicionDto): void {
  if (dto.stockMinimo !== 0)
    throw new ApiError(ERRORES.SERVICIO_SIN_STOCK, { campo: "stockMinimo" });
  if (dto.pesoUnitario !== null)
    throw new ApiError(ERRORES.SERVICIO_SIN_STOCK, { campo: "pesoUnitario" });
  if (dto.tamanioPorCapacidad)
    throw new ApiError(ERRORES.SERVICIO_SIN_STOCK, {
      campo: "tamanioPorCapacidad",
    });
  if (dto.variantes.length !== 1)
    throw new ApiError(ERRORES.SERVICIO_VARIANTE_UNICA, { campo: "variantes" });
  const [variante] = dto.variantes;
  for (const atributo of Object.keys(
    VARIANTE_DE_SERVICIO,
  ) as (keyof typeof VARIANTE_DE_SERVICIO)[]) {
    if (variante![atributo] !== null) {
      throw new ApiError(ERRORES.SERVICIO_VARIANTE_UNICA, {
        campo: `variantes.0.${atributo}`,
      });
    }
  }
}

/**
 * Tolerancia de cantidad de un bien en la edición: el esquema no conoce el tipo, y en un servicio ese campo se ignora.
 * Responde como la validación de forma, con el código del campo.
 */
function validarToleranciaDeCantidad(dto: ProductoEdicionDto): void {
  const campos = erroresDeTolerancias(dto, ["toleranciaCantidadPorcentaje"]);
  if (Object.keys(campos).length > 0)
    throw new ApiError(ERRORES_GENERALES.VALIDACION, { campos });
}

/** Datos de una variante listos para guardar. */
function datosVariante(
  variante: ProductoAltaBienDto["variantes"][number],
  codigoSku: string,
) {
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

/**
 * Crea una variante; la de un bien, con su stock en 0 (RNS-MOV-09). La variante de un servicio no tiene stock
 * (decisiones de implementación, STOCK_DISPONIBLE). En un producto activo nace activa: sin fotos propias usa las de la
 * principal (RNS-STK-05).
 */
function crearVariante(
  producto: Producto,
  datos: ReturnType<typeof datosVariante>,
  esPrincipal: boolean,
): void {
  const variante = em().create(ProductoVariante, {
    ...datos,
    producto,
    esPrincipal,
    activo: producto.activo,
  });
  if (producto.tipo === TipoProducto.BIEN)
    stockService.crearParaVariante(variante);
}

/** Activa o desactiva el producto junto con todas sus variantes (decisión del equipo). Requiere las variantes cargadas. */
function cambiarEstado(producto: Producto, activo: boolean): void {
  producto.activo = activo;
  for (const variante of producto.variantes.getItems())
    variante.activo = activo;
}

/** Elimina del almacenamiento los archivos de las fotos de las variantes indicadas. */
async function eliminarArchivosDeVariantes(
  variantes: ProductoVariante[],
): Promise<void> {
  if (variantes.length === 0) return;
  const fotos = await em().find(VarianteFoto, { variante: { $in: variantes } });
  for (const foto of fotos) await archivosService.eliminar(foto.clave);
}

/** Variante del producto (404 si no existe o es de otro producto), con sus fotos. */
async function varianteDelProducto(
  productoId: number,
  varianteId: number,
): Promise<ProductoVariante> {
  const variante = await em().findOne(
    ProductoVariante,
    { id: varianteId, producto: productoId },
    { populate: ["fotos", "producto"] },
  );
  if (!variante) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
  return variante;
}

/** Productos de una acción masiva; si alguno no existe, 404 sin cambiar ninguno. */
async function productosSeleccionados(ids: number[]): Promise<Producto[]> {
  const unicos = [...new Set(ids)];
  const productos = await em().find(
    Producto,
    { id: { $in: unicos } },
    { populate: ["variantes"] },
  );
  if (productos.length !== unicos.length)
    throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
  return productos;
}

/**
 * Variante utilizada: referenciada por una venta, una compra o un movimiento de stock. Mientras lo esté, no se elimina.
 * Lo informan los verificadores de uso de esos módulos (convenciones, sección 7.2).
 */
function varianteUtilizada(variante: ProductoVariante): Promise<boolean> {
  return estaEnUso("variante", variante.id);
}

/**
 * Producto utilizado (decisiones de implementación, PRODUCTO, «Baja»): referenciado por una venta, una compra o un movimiento de
 * stock, directamente o a través de alguna de sus variantes. Requiere las variantes cargadas.
 */
async function estaUtilizado(producto: Producto): Promise<boolean> {
  if (await estaEnUso("producto", producto.id)) return true;
  for (const variante of producto.variantes.getItems()) {
    if (await varianteUtilizada(variante)) return true;
  }
  return false;
}

/** CRUD de productos con sus variantes, y registro de precios y costos con vigencia. */
export const productosService = {
  async listar(query: ProductoPaginaDto) {
    const where: FilterQuery<Producto> = {};
    if (query.stock !== undefined)
      where.id = { $in: await stockService.productosPorNivel(query.stock) };
    if (query.activo !== undefined) where.activo = query.activo;
    if (query.tipo !== undefined) where.tipo = query.tipo;
    if (query.categoriaId !== undefined) where.categoria = query.categoriaId;
    if (query.proveedorId !== undefined) where.proveedores = query.proveedorId;
    if (query.q) {
      // Búsqueda por nombre, código interno o SKU de cualquiera de sus variantes
      const patron = `%${escaparLike(query.q)}%`;
      const variantes = await em().find(
        ProductoVariante,
        { codigoSku: { $like: patron } },
        { fields: ["producto"] },
      );
      where.$or = [
        { nombre: { $like: patron } },
        { codigoInterno: { $like: patron } },
        { id: { $in: [...new Set(variantes.map((v) => v.producto.id))] } },
      ];
    }
    return paginar(em(), Producto, query, {
      where,
      populate: [...POBLAR_FILA],
    });
  },

  obtener(id: number): Promise<Producto> {
    return buscarOFallar(Producto, id, { populate: [...POBLAR_DETALLE] });
  },

  /**
   * Alta con sus variantes (RNS-STK-01/02), su costo y, en un bien, su precio iniciales, vigentes desde el alta. Un
   * servicio se crea con una sola variante, sin stock ni precio de venta, con stock mínimo 0 y sin peso (decisiones de
   * implementación, PRODUCTO).
   */
  async crear(dto: ProductoAltaDto): Promise<Producto> {
    const id = await em().transactional(async () => {
      await validarCodigoUnico(dto.codigoInterno);
      const categoria = await categoriaAsignable(dto.categoriaId);
      const proveedores = await proveedoresAsignables(dto.proveedorIds);
      const bien = dto.tipo === TipoProducto.BIEN ? dto : null;
      const variantes = bien ? bien.variantes : [VARIANTE_DE_SERVICIO];
      const skus = prepararSkus(
        dto.codigoInterno,
        variantes,
        bien?.tamanioPorCapacidad ?? false,
      );
      await validarSkusUnicos(
        skus,
        [],
        bien ? undefined : () => "codigoInterno",
      );

      const producto = em().create(Producto, {
        tipo: dto.tipo,
        nombre: dto.nombre,
        descripcion: dto.descripcion,
        stockMinimo: bien?.stockMinimo ?? 0,
        codigoInterno: dto.codigoInterno,
        pesoUnitario: bien?.pesoUnitario ?? null,
        tamanioPorCapacidad: bien?.tamanioPorCapacidad ?? false,
        ...toleranciasAGuardar(dto.tipo, dto),
        categoria,
      });
      producto.proveedores.set(proveedores);
      // RNS-STK-02: la primera variante es la principal
      variantes.forEach((variante, i) =>
        crearVariante(producto, datosVariante(variante, skus[i]!), i === 0),
      );

      const ahora = sinMilisegundos(new Date());
      if (bien)
        em().create(ProductoPrecio, {
          producto,
          precioDesde: ahora,
          valor: montoACentavos(bien.precio),
        });
      em().create(ProductoCosto, {
        producto,
        fechaDesde: ahora,
        valor: montoACentavos(dto.costo),
      });
      await em().flush();
      return producto.id;
    });
    return this.obtener(id);
  },

  /**
   * Edición completa. Las variantes con `id` se actualizan (y se recalcula su SKU), las nuevas se crean con su stock y
   * las que no se envían se eliminan, salvo la principal (RNS-STK-02). El tipo no se edita: un servicio conserva sus
   * datos fijos.
   */
  async actualizar(id: number, dto: ProductoEdicionDto): Promise<Producto> {
    const tareas = await prepararEventoDeProducto("MODIFICADO", [id]);
    await em().transactional(async () => {
      const producto = await buscarOFallar(Producto, id, {
        populate: ["variantes", "proveedores", "categoria"],
      });
      if (producto.tipo === TipoProducto.SERVICIO)
        validarEdicionDeServicio(dto);
      else validarToleranciaDeCantidad(dto);
      const categoria =
        dto.categoriaId === producto.categoria.id
          ? producto.categoria
          : await categoriaAsignable(dto.categoriaId);
      const asignados = new Set(
        producto.proveedores.getItems().map((p) => p.id),
      );
      const proveedores = await proveedoresAsignables(
        dto.proveedorIds,
        asignados,
      );

      const existentes = new Map(
        producto.variantes.getItems().map((v) => [v.id, v]),
      );
      const enviadas = new Set<number>();
      for (const variante of dto.variantes) {
        if (variante.id === undefined) continue;
        if (!existentes.has(variante.id) || enviadas.has(variante.id)) {
          throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
        }
        enviadas.add(variante.id);
      }
      const eliminadas = [...existentes.values()].filter(
        (v) => !enviadas.has(v.id),
      );
      if (eliminadas.some((v) => v.esPrincipal))
        throw new ApiError(ERRORES.VARIANTE_PRINCIPAL, { campo: "variantes" });
      for (const variante of eliminadas) {
        if (await varianteUtilizada(variante))
          throw new ApiError(ERRORES_GENERALES.EN_USO);
      }

      const skus = prepararSkus(
        producto.codigoInterno,
        dto.variantes,
        dto.tamanioPorCapacidad,
      );
      await validarSkusUnicos(skus, [...existentes.keys()]);

      producto.nombre = dto.nombre;
      producto.descripcion = dto.descripcion;
      producto.stockMinimo = dto.stockMinimo;
      producto.pesoUnitario = dto.pesoUnitario;
      producto.tamanioPorCapacidad = dto.tamanioPorCapacidad;
      Object.assign(producto, toleranciasAGuardar(producto.tipo, dto));
      producto.categoria = categoria;
      producto.proveedores.set(proveedores);

      await stockService.eliminarDeVariantes(eliminadas);
      await eliminarArchivosDeVariantes(eliminadas);
      for (const variante of eliminadas) producto.variantes.remove(variante);
      dto.variantes.forEach((variante, i) => {
        const datos = datosVariante(variante, skus[i]!);
        const existente =
          variante.id === undefined ? undefined : existentes.get(variante.id);
        if (existente) Object.assign(existente, datos);
        else crearVariante(producto, datos, false);
      });
      await em().flush();
    });
    ejecutarTareasDeProducto(tareas);
    em().clear();
    return this.obtener(id);
  },

  /**
   * CUU9.2: nuevo precio con su fecha de vigencia, conservando el historial. No se repite una fecha. Un servicio no
   * tiene precio de venta (decisiones de implementación, PRODUCTO_PRECIO y PRODUCTO_COSTO).
   */
  async registrarPrecio(
    id: number,
    dto: RegistroVigenciaDto,
  ): Promise<Producto> {
    const producto = await buscarOFallar(Producto, id);
    if (producto.tipo === TipoProducto.SERVICIO)
      throw new ApiError(ERRORES.SERVICIO_SIN_PRECIO);
    const desde = sinMilisegundos(new Date(dto.desde));
    if (
      (await em().count(ProductoPrecio, { producto, precioDesde: desde })) > 0
    ) {
      throw new ApiError(ERRORES.VIGENCIA_DUPLICADA, { campo: "desde" });
    }
    const tareas = await prepararEventoDeProducto("MODIFICADO", [id]);
    em().create(ProductoPrecio, {
      producto,
      precioDesde: desde,
      valor: montoACentavos(dto.valor),
    });
    await em().flush();
    ejecutarTareasDeProducto(tareas);
    em().clear();
    return this.obtener(id);
  },

  /** RNS-STK-15/18: nuevo costo con su fecha de vigencia, conservando el historial. No se repite una fecha. */
  async registrarCosto(
    id: number,
    dto: RegistroVigenciaDto,
  ): Promise<Producto> {
    const producto = await buscarOFallar(Producto, id);
    const desde = sinMilisegundos(new Date(dto.desde));
    if (
      (await em().count(ProductoCosto, { producto, fechaDesde: desde })) > 0
    ) {
      throw new ApiError(ERRORES.VIGENCIA_DUPLICADA, { campo: "desde" });
    }
    em().create(ProductoCosto, {
      producto,
      fechaDesde: desde,
      valor: montoACentavos(dto.valor),
    });
    await em().flush();
    em().clear();
    return this.obtener(id);
  },

  /** Baja según la sección 7.2: física con sus variantes, precios, costos y stock; lógica si está utilizado. */
  async eliminar(id: number): Promise<TipoBaja> {
    const producto = await buscarOFallar(Producto, id, {
      populate: ["variantes", "precios", "costos"],
    });
    if (await estaUtilizado(producto)) {
      const tareas = producto.activo
        ? await prepararEventoDeProducto("DESACTIVADO", [id])
        : [];
      cambiarEstado(producto, false);
      await em().flush();
      ejecutarTareasDeProducto(tareas);
      return "logica";
    }
    const tareas = await prepararEventoDeProducto("ELIMINADO", [id]);
    await em().transactional(async () => {
      await stockService.eliminarDeVariantes(producto.variantes.getItems());
      await eliminarArchivosDeVariantes(producto.variantes.getItems());
      em().remove(producto);
      await em().flush();
    });
    ejecutarTareasDeProducto(tareas);
    return "fisica";
  },

  /** Asigna la misma categoría a varios productos (RNS-CAT-06/07). Devuelve cuántos cambiaron. */
  async cambiarCategoria(dto: ProductoCambioCategoriaDto): Promise<number> {
    let tareas: Awaited<ReturnType<typeof prepararEventoDeProducto>> = [];
    const cantidad = await em().transactional(async () => {
      const categoria = await categoriaAsignable(dto.categoriaId);
      const productos = await productosSeleccionados(dto.ids);
      const cambian = productos.filter((p) => p.categoria.id !== categoria.id);
      for (const producto of cambian) producto.categoria = categoria;
      tareas = await prepararEventoDeProducto(
        "MODIFICADO",
        cambian.map((p) => p.id),
      );
      await em().flush();
      return cambian.length;
    });
    ejecutarTareasDeProducto(tareas);
    return cantidad;
  },

  /** Desactiva varios productos con sus variantes: dejan de venderse y publicarse. Devuelve cuántos estaban activos. */
  async desactivar(ids: number[]): Promise<number> {
    let tareas: Awaited<ReturnType<typeof prepararEventoDeProducto>> = [];
    const cantidad = await em().transactional(async () => {
      const activos = (await productosSeleccionados(ids)).filter(
        (p) => p.activo,
      );
      tareas = await prepararEventoDeProducto(
        "DESACTIVADO",
        activos.map((p) => p.id),
      );
      for (const producto of activos) cambiarEstado(producto, false);
      await em().flush();
      return activos.length;
    });
    ejecutarTareasDeProducto(tareas);
    return cantidad;
  },

  /**
   * Activa el producto con todas sus variantes. RNS-STK-03: la variante principal de un bien debe tener al menos una
   * foto; las demás sin fotos propias usan las de la principal (RNS-STK-05). Un servicio se activa sin fotos
   * (decisiones de implementación, PRODUCTO).
   */
  async activar(id: number): Promise<Producto> {
    const producto = await buscarOFallar(Producto, id, {
      populate: ["variantes", "variantes.fotos"],
    });
    const principal = producto.variantes.getItems().find((v) => v.esPrincipal);
    const sinFoto = !principal || principal.fotos.length === 0;
    if (producto.tipo === TipoProducto.BIEN && sinFoto)
      throw new ApiError(ERRORES.SIN_FOTO_PRINCIPAL);
    const tareas = producto.activo
      ? []
      : await prepararEventoDeProducto("ACTIVADO", [id]);
    cambiarEstado(producto, true);
    await em().flush();
    ejecutarTareasDeProducto(tareas);
    em().clear();
    return this.obtener(id);
  },

  /**
   * Agrega una foto al final de la variante (RNS-STK-04). Se valida el formato por su contenido y el máximo de fotos
   * por variante; el archivo queda en el almacenamiento configurado.
   */
  async agregarFoto(
    id: number,
    varianteId: number,
    contenido: unknown,
  ): Promise<Producto> {
    const tipo = Buffer.isBuffer(contenido) ? tipoDeImagen(contenido) : null;
    if (!tipo) throw new ApiError(ERRORES.FOTO_FORMATO);
    const tareas = await prepararEventoDeProducto("MODIFICADO", [id]);
    await em().transactional(async () => {
      const variante = await varianteDelProducto(id, varianteId);
      if (variante.fotos.length >= FOTOS_POR_VARIANTE)
        throw new ApiError(ERRORES.FOTOS_LIMITE);
      const { clave, urlPublica } = await archivosService.guardar(
        contenido as Buffer,
        tipo,
      );
      const orden =
        Math.max(0, ...variante.fotos.getItems().map((f) => f.orden)) + 1;
      const foto = em().create(VarianteFoto, {
        variante,
        clave,
        orden,
        url: urlPublica ?? "",
      });
      await em().flush();
      if (!urlPublica) foto.url = urlDeFotoEnApi(foto.id);
      await em().flush();
    });
    ejecutarTareasDeProducto(tareas);
    em().clear();
    return this.obtener(id);
  },

  /** RNS-STK-04/06: nuevo orden de las fotos de la variante; la primera de la lista pasa a ser la de orden 1. */
  async ordenarFotos(
    id: number,
    varianteId: number,
    ids: number[],
  ): Promise<Producto> {
    const tareas = await prepararEventoDeProducto("MODIFICADO", [id]);
    await em().transactional(async () => {
      const variante = await varianteDelProducto(id, varianteId);
      const fotos = new Map(variante.fotos.getItems().map((f) => [f.id, f]));
      if (
        ids.length !== fotos.size ||
        new Set(ids).size !== ids.length ||
        ids.some((fotoId) => !fotos.has(fotoId))
      ) {
        throw new ApiError(ERRORES.ORDEN_FOTOS, { campo: "ids" });
      }
      ids.forEach((fotoId, i) => (fotos.get(fotoId)!.orden = i + 1));
      await em().flush();
    });
    ejecutarTareasDeProducto(tareas);
    em().clear();
    return this.obtener(id);
  },

  /**
   * Elimina una foto y reordena las restantes. Si era la última de la variante principal de un bien activo, el
   * producto se desactiva con sus variantes (RNS-STK-03, decisión del equipo). Un servicio no necesita fotos y sigue
   * activo.
   */
  async eliminarFoto(id: number, fotoId: number): Promise<Producto> {
    const tareas = await prepararEventoDeProducto("MODIFICADO", [id]);
    await em().transactional(async () => {
      const foto = await em().findOne(
        VarianteFoto,
        { id: fotoId, variante: { producto: id } },
        {
          populate: [
            "variante",
            "variante.fotos",
            "variante.producto",
            "variante.producto.variantes",
          ],
        },
      );
      if (!foto) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
      const variante = foto.variante;
      const producto = variante.producto;
      variante.fotos.remove(foto);
      variante.fotos
        .getItems()
        .forEach((restante, i) => (restante.orden = i + 1));
      const sinFotoPrincipal =
        variante.esPrincipal && variante.fotos.length === 0;
      if (
        producto.tipo === TipoProducto.BIEN &&
        sinFotoPrincipal &&
        producto.activo
      )
        cambiarEstado(producto, false);
      await archivosService.eliminar(foto.clave);
      await em().flush();
    });
    ejecutarTareasDeProducto(tareas);
    em().clear();
    return this.obtener(id);
  },

  /** Archivo de una foto, para mostrarla (404 si la foto o su archivo no existen). */
  async archivoDeFoto(fotoId: number) {
    const foto = await buscarOFallar(VarianteFoto, fotoId);
    const archivo = await archivosService.obtener(foto.clave);
    if (!archivo) throw new ApiError(ERRORES_GENERALES.NO_ENCONTRADO);
    return archivo;
  },

  /** RNS-STK-15/18: historial de precios y costos del producto, del más reciente al más antiguo. */
  async historial(id: number) {
    const producto = await buscarOFallar(Producto, id);
    const precios = await em().find(
      ProductoPrecio,
      { producto },
      { orderBy: { precioDesde: "desc" } },
    );
    const costos = await em().find(
      ProductoCosto,
      { producto },
      { orderBy: { fechaDesde: "desc" } },
    );
    return { producto, precios, costos };
  },

  /** Si algún producto usa la categoría. Lo consulta el módulo de categorías antes de asignarle subcategorías (RNS-CAT-06). */
  async categoriaTieneProductos(categoria: Categoria): Promise<boolean> {
    return (await em().count(Producto, { categoria })) > 0;
  },
};
