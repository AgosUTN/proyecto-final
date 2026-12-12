import type { ManejadorProducto } from '../../shared/db/eventos-producto';
import { em } from '../../shared/db/orm';
import { logger } from '../../shared/logger';
import { EstadoPublicacion, PublicacionTiendanube } from './publicacion-tiendanube.entity';
import { publicacionService } from './tiendanube.publicacion';

/**
 * Lo que la tienda online hace cuando cambia el estado de un producto publicado (decisiones de implementación,
 * `PUBLICACION_TIENDANUBE`): desactivarlo o darlo de baja, lógica o física, lo oculta en Tiendanube, y activarlo de
 * nuevo lo publica con sus datos actuales. Un producto que nunca se publicó no genera solicitudes.
 */
export const tiendanubeManejadoresProducto: ManejadorProducto[] = [
  {
    modulo: 'tiendanube',
    async preparar(evento, productoIds) {
      const publicaciones = await em().find(PublicacionTiendanube, {
        producto: { $in: productoIds },
        idExterno: { $ne: null },
        estado: { $ne: EstadoPublicacion.DESVINCULADO },
      });
      // El identificador se lee antes del cambio: con la baja física, la publicación se elimina con el producto
      const pares = publicaciones.map((p) => ({ productoId: p.producto.id, idExterno: p.idExterno as string }));
      if (pares.length === 0) return null;

      if (evento === 'ACTIVADO') {
        return async () => {
          for (const { productoId } of pares) {
            await publicacionService.publicar(productoId).catch((error: unknown) => {
              logger.warn({ err: error, productoId }, 'No se pudo publicar en Tiendanube el producto activado');
            });
          }
        };
      }
      return async () => {
        await publicacionService.ocultar(pares);
      };
    },
  },
];
