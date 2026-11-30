import type { FilterQuery } from '@mikro-orm/mysql';
import { normalizarCuit } from '../../shared/cuit';
import { dinero } from '../../shared/dinero';
import { em } from '../../shared/db/orm';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { productosService } from '../productos/productos.service';
import { MetodoPagoProveedor, Proveedor } from './proveedor.entity';
import { ERRORES } from './proveedores.errors';
import type { ProveedorAltaDto, ProveedorEdicionDto, ProveedorPaginaDto } from './proveedores.schemas';

export type TipoBaja = 'fisica' | 'logica';

/** Modelo de dominio, PROVEEDOR: el CUIT no se repite entre proveedores, aunque estén inactivos. */
async function validarCuitUnico(cuit: string, exceptoId?: number): Promise<void> {
  const where: FilterQuery<Proveedor> = { cuit };
  if (exceptoId !== undefined) where.id = { $ne: exceptoId };
  if ((await em().count(Proveedor, where)) > 0) throw new ApiError(ERRORES.CUIT_DUPLICADO, { campo: 'cuit' });
}

/** Datos del formulario listos para guardar: CUIT sin guiones, métodos sin repetir y monto en dos decimales exactos. */
function normalizar(dto: ProveedorAltaDto | ProveedorEdicionDto) {
  return {
    razonSocial: dto.razonSocial,
    cuit: normalizarCuit(dto.cuit),
    email: dto.email,
    telefono: dto.telefono,
    plazoEntregaDias: dto.plazoEntregaDias,
    metodosPago: Object.values(MetodoPagoProveedor).filter((metodo) => dto.metodosPago.includes(metodo)),
    condicionTributaria: dto.condicionTributaria,
    montoMinimoCompra: dinero.redondear(dto.montoMinimoCompra),
  };
}

/** Un CUIT escrito con guiones se busca como está guardado, sin ellos. */
function textoDeBusqueda(q: string | undefined): string | undefined {
  return q && /^[\d\s-]+$/.test(q) ? normalizarCuit(q) : q;
}

/**
 * Proveedor utilizado (modelo de dominio, PROVEEDOR, «Baja»): asignado a algún producto o con al menos una orden de
 * compra. Punto de control: cuando exista el módulo de órdenes de compra, consultar también a su servicio.
 */
function estaUtilizado(proveedor: Proveedor): Promise<boolean> {
  return productosService.proveedorTieneProductos(proveedor);
}

/** CRUD del maestro de proveedores. */
export const proveedoresService = {
  listar(query: ProveedorPaginaDto) {
    const where: FilterQuery<Proveedor> = {};
    if (query.condicionTributaria !== undefined) where.condicionTributaria = query.condicionTributaria;
    return paginar(
      em(),
      Proveedor,
      { ...query, q: textoDeBusqueda(query.q) },
      { buscarEn: ['razonSocial', 'cuit', 'email'], where },
    );
  },

  obtener(id: number): Promise<Proveedor> {
    return buscarOFallar(Proveedor, id);
  },

  async crear(dto: ProveedorAltaDto): Promise<Proveedor> {
    const datos = normalizar(dto);
    await validarCuitUnico(datos.cuit);
    const proveedor = em().create(Proveedor, datos);
    await em().flush();
    return proveedor;
  },

  async actualizar(id: number, dto: ProveedorEdicionDto): Promise<Proveedor> {
    const proveedor = await this.obtener(id);
    const datos = normalizar(dto);
    await validarCuitUnico(datos.cuit, proveedor.id);
    Object.assign(proveedor, datos);
    await em().flush();
    return proveedor;
  },

  /** Baja según la sección 7.2 de las convenciones y el modelo de dominio (PROVEEDOR, «Baja»). */
  async eliminar(id: number): Promise<TipoBaja> {
    const proveedor = await this.obtener(id);
    if (await estaUtilizado(proveedor)) {
      proveedor.activo = false;
      await em().flush();
      return 'logica';
    }
    em().remove(proveedor);
    await em().flush();
    return 'fisica';
  },

  /** Vuelve a activar un proveedor dado de baja lógica. Si ya está activo, no cambia nada. */
  async reactivar(id: number): Promise<Proveedor> {
    const proveedor = await this.obtener(id);
    proveedor.activo = true;
    await em().flush();
    return proveedor;
  },
};
