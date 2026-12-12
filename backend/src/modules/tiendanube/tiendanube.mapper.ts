import { env } from '../../config/env';
import type { AplicacionTiendanube } from './aplicacion-tiendanube.entity';
import type { ConexionTiendanube } from './conexion-tiendanube.entity';
import type { PublicacionTiendanube } from './publicacion-tiendanube.entity';
import type { ConexionTiendanubeDto, PublicacionResumenDto, PublicacionTiendanubeDto } from './tiendanube.dto';

export const TiendanubeMapper = {
  conexion: (c: ConexionTiendanube | null, a: AplicacionTiendanube | null): ConexionTiendanubeDto => ({
    aplicacion: a ? { appId: a.appId, nombre: a.nombre, correoContacto: a.correoContacto } : null,
    vinculada: c !== null,
    servicio: env.SERVICIO_TIENDANUBE,
    tiendaId: c?.tiendaId ?? null,
    nombreTienda: c?.nombreTienda ?? null,
    urlTienda: c?.urlTienda ?? null,
    permisos: c?.permisos
      ? c.permisos
          .split(',')
          .map((permiso) => permiso.trim())
          .filter(Boolean)
      : [],
    fechaVinculacion: c?.fechaVinculacion.toISOString() ?? null,
  }),

  resumen: (p: PublicacionTiendanube): PublicacionResumenDto => ({
    productoId: p.producto.id,
    estado: p.estado,
    url: p.url ?? null,
  }),

  publicacion: (
    productoId: number,
    p: PublicacionTiendanube | null,
    avisos: PublicacionTiendanubeDto['avisos'],
  ): PublicacionTiendanubeDto => ({
    productoId,
    estado: p?.estado ?? null,
    idExterno: p?.idExterno ?? null,
    url: p?.url ?? null,
    ultimoError: p?.ultimoError ?? null,
    fechaSincronizacion: p?.fechaSincronizacion?.toISOString() ?? null,
    avisos,
  }),
};
