import { CondicionIva } from '../../shared/condicion-iva';
import { em } from '../../shared/db/orm';
import { montoACentavos } from '../../shared/dinero';
import { ApiError } from '../../shared/http/api-error';
import { redondearPorcentaje } from '../../shared/porcentaje';
import { DatosFiscales } from './datos-fiscales.entity';
import { ERRORES } from './datos-fiscales.errors';
import type { DatosFiscalesEdicionDto } from './datos-fiscales.schemas';

/**
 * Valores con los que se crean los datos fiscales al arrancar (decisiones de implementación, DATOS_FISCALES). El CUIT,
 * la razón social y el importe máximo del ticket se crean vacíos. Son un punto de partida: el administrador los ajusta
 * desde Parámetros.
 */
const VALORES_INICIALES = {
  condicionIva: CondicionIva.RESPONSABLE_INSCRIPTO,
  puntoVenta: 1,
  alicuotaIvaGeneral: 21,
  preciosIncluyenIva: true,
  /** $10.000.000, en centavos. */
  montoIdentificacionConsumidorFinal: 1_000_000_000,
} as const;

/** Datos fiscales con el CUIT y la razón social informados. */
export type DatosFiscalesCompletos = DatosFiscales & { cuit: string; razonSocial: string };

/** Si los datos fiscales tienen el CUIT y la razón social que exigen las ventas. */
export function estanCompletos(datos: DatosFiscales): datos is DatosFiscalesCompletos {
  return !!datos.cuit && !!datos.razonSocial;
}

/** Datos fiscales del negocio: registro único, solo editable (convenciones, sección 7.5). */
export const datosFiscalesService = {
  /** Los datos vigentes. Si no existen, el manejador central responde 404 `NO_ENCONTRADO`. */
  obtener(): Promise<DatosFiscales> {
    return em().findOneOrFail(DatosFiscales, { id: { $gt: 0 } }, { orderBy: { id: 'asc' } });
  },

  /** Los datos vigentes, para registrar una venta: falla si faltan el CUIT o la razón social. */
  async obtenerCompletos(): Promise<DatosFiscalesCompletos> {
    const datos = await this.obtener();
    if (!estanCompletos(datos)) throw new ApiError(ERRORES.INCOMPLETOS);
    return datos;
  },

  async actualizar(dto: DatosFiscalesEdicionDto): Promise<DatosFiscales> {
    const datos = await this.obtener();
    datos.cuit = dto.cuit;
    datos.razonSocial = dto.razonSocial;
    datos.domicilioComercial = dto.domicilioComercial;
    datos.ingresosBrutos = dto.ingresosBrutos;
    datos.inicioActividades = dto.inicioActividades;
    datos.condicionIva = dto.condicionIva;
    datos.puntoVenta = dto.puntoVenta;
    datos.alicuotaIvaGeneral = redondearPorcentaje(dto.alicuotaIvaGeneral);
    datos.preciosIncluyenIva = dto.preciosIncluyenIva;
    datos.montoMaximoTicket = dto.montoMaximoTicket === null ? null : montoACentavos(dto.montoMaximoTicket);
    datos.montoIdentificacionConsumidorFinal = montoACentavos(dto.montoIdentificacionConsumidorFinal);
    await em().flush();
    return datos;
  },

  /** Crea los datos fiscales al arrancar si no existen. Devuelve si los creó. */
  async asegurarRegistro(): Promise<boolean> {
    if ((await em().count(DatosFiscales, {})) > 0) return false;
    em().create(DatosFiscales, { ...VALORES_INICIALES, cuit: null, razonSocial: null, montoMaximoTicket: null });
    await em().flush();
    return true;
  },
};
