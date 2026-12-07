import { em } from '../../shared/db/orm';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { redondearPorcentaje } from '../../shared/porcentaje';
import { MedioPago, NombreMedioPago } from './medio-pago.entity';
import type { MedioPagoEdicionDto, MedioPagoPaginaDto } from './medios-pago.schemas';

type DatosMedio = Pick<MedioPago, 'requiereProcesamiento' | 'comisionPorcentaje'>;

/**
 * Valores con los que se crea cada medio al arrancar (decisiones de implementación, CANAL_VENTA y MEDIO_PAGO): el
 * cobro con débito o crédito pasa por el procesador de pagos; el de efectivo o transferencia lo confirma el empleado.
 * Son un punto de partida: el administrador los ajusta desde Parámetros.
 */
const VALORES_INICIALES: Record<NombreMedioPago, DatosMedio> = {
  [NombreMedioPago.EFECTIVO]: { requiereProcesamiento: false, comisionPorcentaje: 0 },
  [NombreMedioPago.DEBITO]: { requiereProcesamiento: true, comisionPorcentaje: 2 },
  [NombreMedioPago.CREDITO]: { requiereProcesamiento: true, comisionPorcentaje: 2 },
  [NombreMedioPago.TRANSFERENCIA]: { requiereProcesamiento: false, comisionPorcentaje: 0 },
};

/** Catálogo de medios de pago (RNS-MPG-01): filas fijas, solo editables (convenciones, sección 7.5). */
export const mediosPagoService = {
  listar(query: MedioPagoPaginaDto) {
    return paginar(em(), MedioPago, query);
  },

  obtener(id: number): Promise<MedioPago> {
    return buscarOFallar(MedioPago, id);
  },

  /** RNS-MPG-02: la comisión es informativa; se edita junto con el indicador de procesamiento. */
  async actualizar(id: number, dto: MedioPagoEdicionDto): Promise<MedioPago> {
    const medio = await this.obtener(id);
    medio.requiereProcesamiento = dto.requiereProcesamiento;
    medio.comisionPorcentaje = redondearPorcentaje(dto.comisionPorcentaje);
    await em().flush();
    return medio;
  },

  /** Crea al arrancar los medios que falten, con sus valores iniciales. Devuelve cuántos creó. */
  async asegurarCatalogo(): Promise<number> {
    const existentes = new Set((await em().find(MedioPago, {})).map((m) => m.nombre));
    const faltantes = Object.values(NombreMedioPago).filter((nombre) => !existentes.has(nombre));
    for (const nombre of faltantes) em().create(MedioPago, { nombre, ...VALORES_INICIALES[nombre] });
    await em().flush();
    return faltantes.length;
  },
};
