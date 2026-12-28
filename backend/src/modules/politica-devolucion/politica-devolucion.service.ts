import { em } from '../../shared/db/orm';
import { PoliticaDevolucion } from './politica-devolucion.entity';
import { DIAS_MINIMOS_A_DISTANCIA, type PoliticaDevolucionEdicionDto } from './politica-devolucion.schemas';

/**
 * Días sin motivo con los que se crea la política al arrancar: los 10 días corridos del derecho de arrepentimiento de
 * la Ley 24.240. Es un punto de partida: el administrador lo ajusta desde Parámetros.
 */
const DIAS_INICIALES = 10;

/** Política de devolución: registro único, solo editable (convenciones, sección 7.5). */
export const politicaDevolucionService = {
  /** La política vigente. Si no existe, el manejador central responde 404 `NO_ENCONTRADO`. */
  obtener(): Promise<PoliticaDevolucion> {
    return em().findOneOrFail(PoliticaDevolucion, { id: { $gt: 0 } }, { orderBy: { id: 'asc' } });
  },

  async actualizar(dto: PoliticaDevolucionEdicionDto): Promise<PoliticaDevolucion> {
    const politica = await this.obtener();
    politica.diasHastaSinMotivo = dto.diasHastaSinMotivo;
    politica.diasHastaSinMotivoDistancia = dto.diasHastaSinMotivoDistancia;
    await em().flush();
    return politica;
  },

  /** Días de arrepentimiento con los que se registra una venta a distancia. Sin política, los que otorga la ley. */
  async diasADistancia(): Promise<number> {
    const politica = await em().findOne(PoliticaDevolucion, { id: { $gt: 0 } }, { orderBy: { id: 'asc' } });
    return politica?.diasHastaSinMotivoDistancia ?? DIAS_MINIMOS_A_DISTANCIA;
  },

  /** Crea la política al arrancar si no existe. Devuelve si la creó. */
  async asegurarRegistro(): Promise<boolean> {
    if ((await em().count(PoliticaDevolucion, {})) > 0) return false;
    em().create(PoliticaDevolucion, { diasHastaSinMotivo: DIAS_INICIALES });
    await em().flush();
    return true;
  },
};
