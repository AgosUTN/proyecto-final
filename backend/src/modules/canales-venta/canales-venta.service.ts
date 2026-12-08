import { em } from '../../shared/db/orm';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { redondearPorcentaje } from '../../shared/porcentaje';
import { CanalVenta, NombreCanalVenta } from './canal-venta.entity';
import type { CanalVentaEdicionDto, CanalVentaPaginaDto } from './canales-venta.schemas';

type DatosCanal = Pick<CanalVenta, 'comisionPorcentaje' | 'esAutomatizado' | 'requiereEnvio'>;

/**
 * Valores con los que se crea cada canal al arrancar (modelo de dominio, CANAL_VENTA). Son un punto de partida: el
 * administrador los ajusta desde Parámetros.
 */
const VALORES_INICIALES: Record<NombreCanalVenta, DatosCanal> = {
  [NombreCanalVenta.MOSTRADOR]: { comisionPorcentaje: 0, esAutomatizado: false, requiereEnvio: false },
  [NombreCanalVenta.MERCADO_LIBRE]: { comisionPorcentaje: 15, esAutomatizado: true, requiereEnvio: true },
  [NombreCanalVenta.ECOMMERCE_PROPIO]: { comisionPorcentaje: 0, esAutomatizado: true, requiereEnvio: true },
  // CUU12.1: la venta por redes sociales se retira en el local o se envía
  [NombreCanalVenta.REDES_SOCIALES]: { comisionPorcentaje: 0, esAutomatizado: false, requiereEnvio: true },
  [NombreCanalVenta.VENTA_MANUAL_MAYORISTA]: { comisionPorcentaje: 0, esAutomatizado: false, requiereEnvio: false },
};

/** Catálogo de canales de venta: filas fijas, solo editables (convenciones, sección 7.5). */
export const canalesVentaService = {
  listar(query: CanalVentaPaginaDto) {
    return paginar(em(), CanalVenta, query);
  },

  obtener(id: number): Promise<CanalVenta> {
    return buscarOFallar(CanalVenta, id);
  },

  /** RNS-CAN-03: la comisión es informativa; se edita junto con los indicadores del canal. */
  async actualizar(id: number, dto: CanalVentaEdicionDto): Promise<CanalVenta> {
    const canal = await this.obtener(id);
    canal.comisionPorcentaje = redondearPorcentaje(dto.comisionPorcentaje);
    canal.esAutomatizado = dto.esAutomatizado;
    canal.requiereEnvio = dto.requiereEnvio;
    await em().flush();
    return canal;
  },

  /** Crea al arrancar los canales que falten, con sus valores iniciales. Devuelve cuántos creó. */
  async asegurarCatalogo(): Promise<number> {
    const existentes = new Set((await em().find(CanalVenta, {})).map((c) => c.nombre));
    const faltantes = Object.values(NombreCanalVenta).filter((nombre) => !existentes.has(nombre));
    for (const nombre of faltantes) em().create(CanalVenta, { nombre, ...VALORES_INICIALES[nombre] });
    await em().flush();
    return faltantes.length;
  },
};
