import { UniqueConstraintViolationException } from '@mikro-orm/core';
import { LockMode, type FilterQuery } from '@mikro-orm/mysql';
import { normalizarBusquedaCuit } from '../../shared/cuit';
import { em } from '../../shared/db/orm';
import { estaEnUso } from '../../shared/db/uso';
import { montoACentavos } from '../../shared/dinero';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { redondearPorcentaje } from '../../shared/porcentaje';
import { CondicionPago } from '../condiciones-pago/condicion-pago.entity';
import { MetodoPagoProveedor, Proveedor } from './proveedor.entity';
import { ERRORES } from './proveedores.errors';
import type { ProveedorAltaDto, ProveedorEdicionDto, ProveedorPaginaDto } from './proveedores.schemas';

export type TipoBaja = 'fisica' | 'logica';

/** Decisiones de implementación, PROVEEDOR: el CUIT es único entre todos los proveedores, activos o inactivos. */
async function validarCuitUnico(cuit: string, exceptoId?: number): Promise<void> {
  const where: FilterQuery<Proveedor> = { cuit };
  if (exceptoId !== undefined) where.id = { $ne: exceptoId };
  if ((await em().count(Proveedor, where)) > 0) throw new ApiError(ERRORES.CUIT_DUPLICADO, { campo: 'cuit' });
}

/**
 * Decisiones de implementación, PROVEEDOR: la condición de pago habitual es opcional y debe estar activa. La regla se
 * aplica al asignarla: si el proveedor ya la tenía y se desactivó después, la edición la conserva.
 */
async function condicionAsignable(id: number | null, actual: CondicionPago | null = null): Promise<CondicionPago | null> {
  if (id === null) return null;
  if (actual?.id === id) return actual;
  const condicion = await em().findOne(CondicionPago, { id });
  if (!condicion || !condicion.activo) {
    throw new ApiError(ERRORES.CONDICION_PAGO_NO_DISPONIBLE, { campo: 'condicionPagoHabitualId' });
  }
  return condicion;
}

/**
 * Guarda los cambios. Si dos solicitudes con el mismo CUIT pasan juntas la validación, la clave única de la base
 * rechaza la segunda: se informa como el CUIT duplicado, sobre su campo, igual que el control previo.
 */
async function guardar(): Promise<void> {
  try {
    await em().flush();
  } catch (error) {
    if (error instanceof UniqueConstraintViolationException) {
      throw new ApiError(ERRORES.CUIT_DUPLICADO, { campo: 'cuit' });
    }
    throw error;
  }
}

/**
 * Decisiones de implementación, PROVEEDOR: los métodos de pago se guardan como sus códigos separados por comas, sin
 * repetir y en el orden de `MetodoPagoProveedor`.
 */
function textoDeMetodos(metodos: MetodoPagoProveedor[]): string {
  return Object.values(MetodoPagoProveedor)
    .filter((metodo) => metodos.includes(metodo))
    .join(',');
}

/**
 * Datos del formulario, con los métodos de pago como texto, el monto mínimo en centavos y la condición habitual ya
 * validada.
 */
function datosDelFormulario(dto: ProveedorAltaDto | ProveedorEdicionDto, condicionPagoHabitual: CondicionPago | null) {
  return {
    razonSocial: dto.razonSocial,
    cuit: dto.cuit,
    email: dto.email,
    telefono: dto.telefono,
    plazoEntregaDias: dto.plazoEntregaDias,
    metodosPago: textoDeMetodos(dto.metodosPago),
    condicionTributaria: dto.condicionTributaria,
    montoMinimoCompra: montoACentavos(dto.montoMinimoCompra),
    tasaInteresMoraAnual: redondearPorcentaje(dto.tasaInteresMoraAnual),
    condicionPagoHabitual,
  };
}

/**
 * Decisiones de implementación, PROVEEDOR («Baja»): un proveedor es utilizado si tiene al menos una orden de compra,
 * en cualquier estado, o suministra al menos un producto (RNS-OC-10). Lo informan los verificadores de uso de esos
 * módulos (convenciones, sección 7.2): hoy, el de productos.
 */
function estaUtilizado(proveedor: Proveedor): Promise<boolean> {
  return estaEnUso('proveedor', proveedor.id);
}

/**
 * CRUD de proveedores. El formato y el dígito verificador del CUIT los valida el esquema. RNS-OC-09 (monto mínimo y
 * proveedor inactivo) y RNS-OC-10 (proveedores de cada producto) los aplican los módulos de órdenes de compra y de
 * productos con `activo` y `montoMinimoCompra`. RNS-CCP-01: la cuenta corriente no se guarda; se calcula a partir de
 * las notas de crédito, los compromisos de pago y los pagos.
 */
export const proveedoresService = {
  listar(query: ProveedorPaginaDto) {
    const where: FilterQuery<Proveedor> = {};
    if (query.condicionTributaria) where.condicionTributaria = query.condicionTributaria;
    const consulta = { ...query, q: normalizarBusquedaCuit(query.q) };
    return paginar(em(), Proveedor, consulta, { buscarEn: ['razonSocial', 'cuit', 'email'], where });
  },

  obtener(id: number): Promise<Proveedor> {
    return buscarOFallar(Proveedor, id, { populate: ['condicionPagoHabitual'] });
  },

  /**
   * Proveedor bloqueado hasta el fin de la transacción, o `null` si no existe. Los documentos de compra y los pagos lo
   * bloquean antes que cualquier otra fila: la imputación de un grupo y el saldo a favor dependen de varios documentos
   * del proveedor, y dos operaciones simultáneas no pueden calcularlos a la vez.
   */
  bloquear(id: number): Promise<Proveedor | null> {
    return em().findOne(Proveedor, { id }, { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true });
  },

  async crear(dto: ProveedorAltaDto): Promise<Proveedor> {
    await validarCuitUnico(dto.cuit);
    const condicion = await condicionAsignable(dto.condicionPagoHabitualId);
    const proveedor = em().create(Proveedor, datosDelFormulario(dto, condicion));
    await guardar();
    return proveedor;
  },

  async actualizar(id: number, dto: ProveedorEdicionDto): Promise<Proveedor> {
    const proveedor = await this.obtener(id);
    await validarCuitUnico(dto.cuit, proveedor.id);
    const condicion = await condicionAsignable(dto.condicionPagoHabitualId, proveedor.condicionPagoHabitual);
    Object.assign(proveedor, datosDelFormulario(dto, condicion));
    await guardar();
    return proveedor;
  },

  /** Baja según la sección 7.2 de las convenciones: lógica si el proveedor está utilizado, física si no. */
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

  /** Vuelve a activar un proveedor dado de baja lógica, sin condiciones. Si ya está activo, no cambia nada. */
  async reactivar(id: number): Promise<Proveedor> {
    const proveedor = await this.obtener(id);
    proveedor.activo = true;
    await em().flush();
    return proveedor;
  },
};
