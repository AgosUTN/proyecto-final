import { em } from '../../shared/db/orm';
import { centavosAMonto, montoACentavos } from '../../shared/dinero';
import { Provincia } from '../../shared/direccion';
import { diaEnArgentina, sumarDias } from '../../shared/fecha';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { paginar } from '../../shared/http/paginacion';
import { ConfiguracionEnvio } from './configuracion-envio.entity';
import { TarifaEnvio } from './tarifa-envio.entity';
import type { PropuestaEnvioDto } from './tarifas-envio.dto';
import type {
  ConfiguracionEnvioEdicionDto,
  PropuestaEnvioQueryDto,
  TarifaEnvioEdicionDto,
  TarifaEnvioPaginaDto,
} from './tarifas-envio.schemas';

/** Días de entrega con que se crea cada tarifa al arrancar (decisiones de implementación, TARIFA_ENVIO). */
const DIAS_ENTREGA_INICIALES = 5;

/**
 * Envío propuesto para una venta (decisiones de implementación, TARIFA_ENVIO): el importe de la tarifa de la provincia
 * de destino, o 0 si el total de la venta sin el envío alcanza el mínimo para el envío gratuito (RNS-VENTA-15). Sin
 * importe en la tarifa ni envío gratuito, `importe` es `null`: el envío se informa a mano. Los importes, en centavos.
 */
export function proponerEnvio(
  tarifa: Pick<TarifaEnvio, 'importe'>,
  montoMinimoEnvioGratis: number | null | undefined,
  totalSinEnvio: number,
): { importe: number | null; envioGratis: boolean } {
  const envioGratis = montoMinimoEnvioGratis != null && totalSinEnvio >= montoMinimoEnvioGratis;
  if (envioGratis) return { importe: 0, envioGratis };
  return { importe: tarifa.importe ?? null, envioGratis };
}

/** Tarifas de envío por provincia y configuración de los envíos: filas fijas, solo editables (convenciones, 7.5). */
export const tarifasEnvioService = {
  listar(query: TarifaEnvioPaginaDto) {
    return paginar(em(), TarifaEnvio, query);
  },

  obtener(id: number): Promise<TarifaEnvio> {
    return buscarOFallar(TarifaEnvio, id);
  },

  async actualizar(id: number, dto: TarifaEnvioEdicionDto): Promise<TarifaEnvio> {
    const tarifa = await this.obtener(id);
    tarifa.importe = dto.importe === null ? null : montoACentavos(dto.importe);
    tarifa.diasEntrega = dto.diasEntrega;
    await em().flush();
    return tarifa;
  },

  /** Tarifa de una provincia. La usan las ventas y los pedidos (fecha de entrega estimada). */
  deProvincia(provincia: Provincia): Promise<TarifaEnvio> {
    return em().findOneOrFail(TarifaEnvio, { provincia });
  },

  /**
   * Días de entrega de la tarifa de una provincia, para la fecha de entrega estimada del pedido (decisiones de
   * implementación, PEDIDO). Sin tarifa registrada, rigen los días iniciales del catálogo.
   */
  async diasEntrega(provincia: Provincia): Promise<number> {
    const tarifa = await em().findOne(TarifaEnvio, { provincia });
    return tarifa?.diasEntrega ?? DIAS_ENTREGA_INICIALES;
  },

  /** La configuración vigente. Si no existe, el manejador central responde 404 `NO_ENCONTRADO`. */
  configuracion(): Promise<ConfiguracionEnvio> {
    return em().findOneOrFail(ConfiguracionEnvio, { id: { $gt: 0 } }, { orderBy: { id: 'asc' } });
  },

  async actualizarConfiguracion(dto: ConfiguracionEnvioEdicionDto): Promise<ConfiguracionEnvio> {
    const configuracion = await this.configuracion();
    configuracion.montoMinimoEnvioGratis =
      dto.montoMinimoEnvioGratis === null ? null : montoACentavos(dto.montoMinimoEnvioGratis);
    await em().flush();
    return configuracion;
  },

  /** Envío que se propone al cargar una venta con envío a la provincia, con su entrega estimada si se registra hoy. */
  async propuesta(query: PropuestaEnvioQueryDto): Promise<PropuestaEnvioDto> {
    const [tarifa, configuracion] = await Promise.all([this.deProvincia(query.provincia), this.configuracion()]);
    const totalSinEnvio = montoACentavos(query.totalSinEnvio);
    const { importe, envioGratis } = proponerEnvio(tarifa, configuracion.montoMinimoEnvioGratis, totalSinEnvio);
    return {
      provincia: tarifa.provincia,
      importe: importe === null ? null : centavosAMonto(importe),
      envioGratis,
      diasEntrega: tarifa.diasEntrega,
      fechaEntregaEstimada: sumarDias(diaEnArgentina(), tarifa.diasEntrega),
    };
  },

  /**
   * Crea al arrancar las tarifas de las provincias que falten, sin importe, y la configuración de los envíos, vacía.
   * Las filas existentes no se modifican. Devuelve cuántas tarifas creó y si creó la configuración.
   */
  async asegurarCatalogo(): Promise<{ tarifas: number; configuracion: boolean }> {
    const existentes = new Set((await em().find(TarifaEnvio, {})).map((t) => t.provincia));
    const faltantes = Object.values(Provincia).filter((provincia) => !existentes.has(provincia));
    for (const provincia of faltantes) {
      em().create(TarifaEnvio, { provincia, importe: null, diasEntrega: DIAS_ENTREGA_INICIALES });
    }
    const configuracion = (await em().count(ConfiguracionEnvio, {})) === 0;
    if (configuracion) em().create(ConfiguracionEnvio, { montoMinimoEnvioGratis: null });
    await em().flush();
    return { tarifas: faltantes.length, configuracion };
  },
};
