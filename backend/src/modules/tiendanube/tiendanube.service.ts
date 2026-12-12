import { randomBytes } from 'node:crypto';
import { env } from '../../config/env';
import { cifrar, descifrar, huella, iguales } from '../../shared/cifrado';
import { em } from '../../shared/db/orm';
import { ApiError } from '../../shared/http/api-error';
import { logger } from '../../shared/logger';
import { ConexionTiendanube } from './conexion-tiendanube.entity';
import { TiendanubeNoDisponible, TiendanubeRechazo, type AccesoTienda } from './tiendanube';
import { tiendaOnline } from './tiendanube.cliente';
import { ERRORES } from './tiendanube.errors';

/** Usos de las claves derivadas de la integración (convenciones, sección 6.1). */
const USO_CREDENCIAL = 'tiendanube-credencial';
const USO_AUTORIZACION = 'tiendanube-autorizacion';

/** Vigencia del pedido de autorización: el tiempo para completarla en Tiendanube. */
const VIGENCIA_AUTORIZACION_MS = 10 * 60 * 1000;

/** Resultado de la vinculación, que se informa a la pantalla de Parámetros al volver de Tiendanube. */
export type ResultadoVinculacion = 'exitosa' | 'vencida' | 'rechazada' | 'no-disponible';

/** `state` del pedido de autorización: vencimiento y valor aleatorio, firmados con una clave propia. */
function emitirEstado(): string {
  const contenido = `${Date.now() + VIGENCIA_AUTORIZACION_MS}.${randomBytes(16).toString('base64url')}`;
  return `${contenido}.${huella(contenido, USO_AUTORIZACION)}`;
}

/** Si el `state` lo emitió el sistema y sigue vigente. */
function estadoValido(estado: string | undefined): boolean {
  const partes = estado?.split('.') ?? [];
  if (partes.length !== 3) return false;
  const [vence, aleatorio, firma] = partes as [string, string, string];
  return iguales(firma, huella(`${vence}.${aleatorio}`, USO_AUTORIZACION)) && Number(vence) > Date.now();
}

/**
 * Convierte una falla de Tiendanube en el error de la API: una credencial que Tiendanube no acepta, un rechazo con su
 * motivo en `detalle` o la falta de respuesta. Cualquier otro error se relanza sin cambios.
 */
export function errorDeTiendanube(error: unknown): unknown {
  if (error instanceof TiendanubeRechazo) {
    if (error.status === 401) return new ApiError(ERRORES.CREDENCIAL_INVALIDA);
    return new ApiError(ERRORES.RECHAZO, { detalle: error.detalle });
  }
  if (error instanceof TiendanubeNoDisponible) return new ApiError(ERRORES.NO_DISPONIBLE);
  return error;
}

export const tiendanubeService = {
  /** Tienda vinculada, o `null` si no hay ninguna. */
  conexion(): Promise<ConexionTiendanube | null> {
    return em().findOne(ConexionTiendanube, { id: { $gt: 0 } }, { orderBy: { id: 'desc' } });
  },

  /** Credencial de la tienda vinculada y la ubicación de su stock; 409 si no hay ninguna vinculada. */
  async acceso(): Promise<{
    acceso: AccesoTienda;
    ubicacionId: string | null;
  }> {
    const conexion = await this.conexion();
    const token = conexion ? descifrar(conexion.credencial, USO_CREDENCIAL) : null;
    if (!conexion || !token) throw new ApiError(ERRORES.NO_VINCULADA);
    return {
      acceso: { tiendaId: conexion.tiendaId, token },
      ubicacionId: conexion.ubicacionId ?? null,
    };
  },

  /** Dirección de Tiendanube donde se autoriza la aplicación, con un `state` firmado que vence en diez minutos. */
  iniciarVinculacion(): { direccion: string } {
    return { direccion: tiendaOnline.direccionAutorizacion(emitirEstado()) };
  },

  /**
   * Completa la vinculación al volver de Tiendanube: valida el `state`, canjea el código por la credencial y la guarda
   * cifrada, en lugar de la anterior. Nunca lanza: informa el resultado para la pantalla.
   */
  async completarVinculacion(codigo: string | undefined, estado: string | undefined): Promise<ResultadoVinculacion> {
    if (!estadoValido(estado)) return 'vencida';
    if (!codigo) return 'rechazada';
    try {
      const autorizacion = await tiendaOnline.autorizar(codigo);
      const acceso = {
        tiendaId: autorizacion.tiendaId,
        token: autorizacion.token,
      };
      const datos = await tiendaOnline.datosTienda(acceso);
      await em().transactional(async () => {
        await em().nativeDelete(ConexionTiendanube, {});
        em().create(ConexionTiendanube, {
          tiendaId: autorizacion.tiendaId,
          credencial: cifrar(autorizacion.token, USO_CREDENCIAL),
          permisos: autorizacion.permisos.slice(0, 500),
          nombreTienda: datos.nombre.slice(0, 200),
          urlTienda: datos.url?.slice(0, 300) ?? null,
          ubicacionId: datos.ubicacionId,
          fechaVinculacion: new Date(),
        });
      });
      logger.info({ tiendaId: autorizacion.tiendaId }, 'Tienda online vinculada');
      return 'exitosa';
    } catch (error) {
      if (error instanceof TiendanubeRechazo) return 'rechazada';
      if (error instanceof TiendanubeNoDisponible) return 'no-disponible';
      throw error;
    }
  },

  /** Desvincula la tienda: elimina la credencial y conserva las publicaciones como referencia. */
  async desvincular(): Promise<void> {
    await em().nativeDelete(ConexionTiendanube, {});
  },

  /** Dirección de la pantalla de Parámetros a la que vuelve el navegador con el resultado de la vinculación. */
  direccionDeRetorno(resultado: ResultadoVinculacion): string {
    return `${env.CORS_ORIGIN.replace(/\/$/, '')}/config/parametros/tiendanube?vinculacion=${resultado}`;
  },
};
