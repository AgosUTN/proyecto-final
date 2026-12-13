import { em } from '../../shared/db/orm';
import { ConfiguracionVencimientos, DIAS_ANTICIPACION_POR_DEFECTO } from './configuracion-vencimientos.entity';
import type { ConfiguracionVencimientosEdicionDto } from './configuracion-vencimientos.schemas';

/**
 * Configuración de los avisos de vencimiento: registro único, solo editable (convenciones, sección 7.5; decisiones de
 * implementación, CONFIGURACION_VENCIMIENTOS).
 */
export const configuracionVencimientosService = {
  /** La configuración vigente. Si no existe, el manejador central responde 404 `NO_ENCONTRADO`. */
  obtener(): Promise<ConfiguracionVencimientos> {
    return em().findOneOrFail(ConfiguracionVencimientos, { id: { $gt: 0 } }, { orderBy: { id: 'asc' } });
  },

  async actualizar(dto: ConfiguracionVencimientosEdicionDto): Promise<ConfiguracionVencimientos> {
    const configuracion = await this.obtener();
    configuracion.diasAnticipacionVencimientos = dto.diasAnticipacionVencimientos;
    await em().flush();
    return configuracion;
  },

  /** Días de anticipación que rigen para saber qué compromisos están por vencer. */
  async diasAnticipacion(): Promise<number> {
    const configuracion = await em().findOne(ConfiguracionVencimientos, { id: { $gt: 0 } }, { orderBy: { id: 'asc' } });
    return configuracion?.diasAnticipacionVencimientos ?? DIAS_ANTICIPACION_POR_DEFECTO;
  },

  /** Crea el registro al arrancar, con el valor por defecto, si no existe. Devuelve si lo creó. */
  async asegurarRegistro(): Promise<boolean> {
    if ((await em().count(ConfiguracionVencimientos, {})) > 0) return false;
    em().create(ConfiguracionVencimientos, { diasAnticipacionVencimientos: DIAS_ANTICIPACION_POR_DEFECTO });
    await em().flush();
    return true;
  },
};
