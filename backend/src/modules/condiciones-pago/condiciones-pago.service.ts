import type { FilterQuery } from '@mikro-orm/mysql';
import { em } from '../../shared/db/orm';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { CondicionPago } from './condicion-pago.entity';
import { ERRORES } from './condiciones-pago.errors';
import type { CondicionPagoAltaDto, CondicionPagoEdicionDto, CondicionPagoPaginaDto } from './condiciones-pago.schemas';

/** Condición que se crea al arrancar (decisiones de implementación, CONDICION_PAGO): 1 cuota a 0 días. */
const CONTADO = { nombre: 'Contado', cantidadCuotas: 1, diasPrimeraCuota: 0, diasEntreCuotas: 0 } as const;

/** Nombre único entre las condiciones, sin distinguir mayúsculas ni tildes (intercalación de la base). */
async function validarNombreUnico(nombre: string, exceptoId?: number): Promise<void> {
  const where: FilterQuery<CondicionPago> = { nombre };
  if (exceptoId !== undefined) where.id = { $ne: exceptoId };
  if ((await em().count(CondicionPago, where)) > 0) throw new ApiError(ERRORES.NOMBRE_DUPLICADO, { campo: 'nombre' });
}

/**
 * Maestro de condiciones de pago (decisiones de implementación, CONDICION_PAGO): alta y edición, sin baja. Editar una
 * condición no afecta a las órdenes ni a las facturas, que guardaron una copia de sus valores.
 */
export const condicionesPagoService = {
  listar(query: CondicionPagoPaginaDto) {
    return paginar(em(), CondicionPago, query, { buscarEn: ['nombre'] });
  },

  obtener(id: number): Promise<CondicionPago> {
    return buscarOFallar(CondicionPago, id);
  },

  async crear(dto: CondicionPagoAltaDto): Promise<CondicionPago> {
    await validarNombreUnico(dto.nombre);
    const condicion = em().create(CondicionPago, dto);
    await em().flush();
    return condicion;
  },

  async actualizar(id: number, dto: CondicionPagoEdicionDto): Promise<CondicionPago> {
    const condicion = await this.obtener(id);
    await validarNombreUnico(dto.nombre, condicion.id);
    em().assign(condicion, dto);
    await em().flush();
    return condicion;
  },

  /** Crea «Contado» al arrancar si no existe una condición con ese nombre. Devuelve si la creó. */
  async asegurarContado(): Promise<boolean> {
    if ((await em().count(CondicionPago, { nombre: CONTADO.nombre })) > 0) return false;
    em().create(CondicionPago, { ...CONTADO });
    await em().flush();
    return true;
  },
};
