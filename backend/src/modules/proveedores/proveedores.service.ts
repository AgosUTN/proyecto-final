import type { FilterQuery } from '@mikro-orm/mysql';
import { em } from '../../shared/db/orm';
import { estaEnUso } from '../../shared/db/uso';
import { montoACentavos } from '../../shared/dinero';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { Proveedor } from './proveedor.entity';
import { ERRORES } from './proveedores.errors';
import type { ProveedorAltaDto, ProveedorEdicionDto, ProveedorPaginaDto } from './proveedores.schemas';

export type TipoBaja = 'fisica' | 'logica';

/** Pesos del dígito verificador del CUIT, sobre sus diez primeros dígitos. */
const PESOS_CUIT = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/**
 * Decisiones de implementación, PROVEEDOR: verificador igual a 11 menos el resto de dividir la suma ponderada por 11.
 * Un resultado de 11 equivale a 0 y uno de 10 hace inválido al CUIT. Recibe el CUIT ya normalizado a 11 dígitos.
 */
function validarCuit(cuit: string): void {
  const suma = PESOS_CUIT.reduce((total, peso, i) => total + peso * Number(cuit[i]), 0);
  const verificador = 11 - (suma % 11);
  const esperado = verificador === 11 ? 0 : verificador;
  if (esperado === 10 || esperado !== Number(cuit[10])) throw new ApiError(ERRORES.CUIT_INVALIDO, { campo: 'cuit' });
}

/** Decisiones de implementación, PROVEEDOR: el CUIT es único entre todos los proveedores, activos o inactivos. */
async function validarCuitUnico(cuit: string, exceptoId?: number): Promise<void> {
  const where: FilterQuery<Proveedor> = { cuit };
  if (exceptoId !== undefined) where.id = { $ne: exceptoId };
  if ((await em().count(Proveedor, where)) > 0) throw new ApiError(ERRORES.CUIT_DUPLICADO, { campo: 'cuit' });
}

/** La búsqueda por CUIT admite guiones, igual que el alta: «20-1234» busca «201234». */
function normalizarBusqueda(q: string | undefined): string | undefined {
  return q && /^[\d-]+$/.test(q) ? q.replace(/-/g, '') : q;
}

/** Datos del formulario, con el monto mínimo en centavos. */
function datosDelFormulario(dto: ProveedorAltaDto | ProveedorEdicionDto) {
  return {
    razonSocial: dto.razonSocial,
    cuit: dto.cuit,
    email: dto.email,
    telefono: dto.telefono,
    plazoEntregaDias: dto.plazoEntregaDias,
    metodosPago: dto.metodosPago,
    condicionTributaria: dto.condicionTributaria,
    montoMinimoCompra: montoACentavos(dto.montoMinimoCompra),
  };
}

/**
 * CRUD de proveedores. RNS-OC-09 (monto mínimo y proveedor inactivo) y RNS-OC-10 (proveedores de cada producto) los
 * aplican los módulos de órdenes de compra y de productos con `activo` y `montoMinimoCompra`. RNS-CCP-01: la cuenta
 * corriente no se guarda; se calculará a partir de los compromisos de pago y los pagos.
 */
export const proveedoresService = {
  listar(query: ProveedorPaginaDto) {
    const where: FilterQuery<Proveedor> = {};
    if (query.condicionTributaria) where.condicionTributaria = query.condicionTributaria;
    const consulta = { ...query, q: normalizarBusqueda(query.q) };
    return paginar(em(), Proveedor, consulta, { buscarEn: ['razonSocial', 'cuit'], where });
  },

  obtener(id: number): Promise<Proveedor> {
    return buscarOFallar(Proveedor, id);
  },

  async crear(dto: ProveedorAltaDto): Promise<Proveedor> {
    validarCuit(dto.cuit);
    await validarCuitUnico(dto.cuit);
    const proveedor = em().create(Proveedor, datosDelFormulario(dto));
    await em().flush();
    return proveedor;
  },

  async actualizar(id: number, dto: ProveedorEdicionDto): Promise<Proveedor> {
    const proveedor = await this.obtener(id);
    validarCuit(dto.cuit);
    await validarCuitUnico(dto.cuit, proveedor.id);
    Object.assign(proveedor, datosDelFormulario(dto));
    await em().flush();
    return proveedor;
  },

  /**
   * Decisiones de implementación, PROVEEDOR («Baja»): un proveedor es utilizado si tiene al menos una orden de compra,
   * en cualquier estado, o suministra al menos un producto (RNS-OC-10). Lo informan los verificadores de uso de esos
   * módulos (convenciones, sección 7.2): hoy, el de productos.
   */
  estaUtilizado(proveedor: Proveedor): Promise<boolean> {
    return estaEnUso('proveedor', proveedor.id);
  },

  /** Baja según la sección 7.2 de las convenciones: lógica si el proveedor está utilizado, física si no. */
  async eliminar(id: number): Promise<TipoBaja> {
    const proveedor = await this.obtener(id);
    if (await proveedoresService.estaUtilizado(proveedor)) {
      proveedor.activo = false;
      await em().flush();
      return 'logica';
    }
    em().remove(proveedor);
    await em().flush();
    return 'fisica';
  },

  /** Vuelve a activar un proveedor dado de baja lógica, sin condiciones. Si ya está activo, no cambia nada. */
  async reactivar(id: number): Promise<Proveedor> {
    const proveedor = await this.obtener(id);
    proveedor.activo = true;
    await em().flush();
    return proveedor;
  },
};
