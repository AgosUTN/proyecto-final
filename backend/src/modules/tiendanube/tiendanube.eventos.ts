import type { FilterQuery } from "@mikro-orm/mysql";
import type { ManejadorProducto } from "../../shared/db/eventos-producto";
import type { ManejadorStock } from "../../shared/db/eventos-stock";
import { em } from "../../shared/db/orm";
import { logger } from "../../shared/logger";
import { ProductoVariante } from "../productos/producto-variante.entity";
import {
  EstadoPublicacion,
  PublicacionTiendanube,
} from "./publicacion-tiendanube.entity";
import {
  ESTADOS_SINCRONIZADOS,
  publicacionService,
} from "./tiendanube.publicacion";

/**
 * Publicaciones de los productos que ya existen en Tiendanube y reciben sus cambios, incluidas las que se están enviando:
 * el cambio queda pendiente para el próximo envío.
 */
function sincronizadas(
  productoIds: number[],
): FilterQuery<PublicacionTiendanube> {
  return {
    producto: { $in: productoIds },
    estado: { $in: [...ESTADOS_SINCRONIZADOS, EstadoPublicacion.PUBLICANDO] },
    idExterno: { $ne: null },
  };
}

/**
 * Lo que la tienda online hace cuando cambia un producto agregado a la integración (decisiones de implementación,
 * `PUBLICACION_TIENDANUBE`): desactivarlo o darlo de baja, lógica o física, lo oculta en Tiendanube; activarlo de nuevo lo
 * publica con sus datos actuales, y modificarlo lo deja pendiente de envío. Un producto que nunca se envió a Tiendanube
 * no genera solicitudes.
 */
export const tiendanubeManejadoresProducto: ManejadorProducto[] = [
  {
    modulo: "tiendanube",
    async preparar(evento, productoIds) {
      if (evento === "MODIFICADO") {
        if (
          (await em().count(
            PublicacionTiendanube,
            sincronizadas(productoIds),
          )) === 0
        )
          return null;
        return async () => {
          await em().nativeUpdate(
            PublicacionTiendanube,
            sincronizadas(productoIds),
            { cambioPendiente: new Date() },
          );
        };
      }
      const publicaciones = await em().find(PublicacionTiendanube, {
        producto: { $in: productoIds },
        idExterno: { $ne: null },
        estado: { $ne: EstadoPublicacion.DESVINCULADO },
      });
      // El identificador se lee antes del cambio: con la baja física, la publicación se elimina con el producto
      const pares = publicaciones.map((p) => ({
        productoId: p.producto.id,
        idExterno: p.idExterno as string,
      }));
      if (pares.length === 0) return null;

      if (evento === "ACTIVADO") {
        return async () => {
          for (const { productoId } of pares) {
            await publicacionService
              .publicar(productoId)
              .catch((error: unknown) => {
                logger.warn(
                  { err: error, productoId },
                  "No se pudo publicar en Tiendanube el producto activado",
                );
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

/**
 * Un movimiento de stock deja pendiente de envío el producto publicado, dentro de la transacción del movimiento. El
 * envío lo hace el sincronizador, sin una transacción abierta.
 */
export const tiendanubeManejadoresStock: ManejadorStock[] = [
  {
    modulo: "tiendanube",
    async stockModificado(varianteIds) {
      const variantes = await em().find(
        ProductoVariante,
        { id: { $in: varianteIds } },
        { populate: ["producto"] },
      );
      const productoIds = [
        ...new Set(variantes.map((variante) => variante.producto.id)),
      ];
      if (productoIds.length === 0) return;
      await em().nativeUpdate(
        PublicacionTiendanube,
        sincronizadas(productoIds),
        { cambioPendiente: new Date() },
      );
    },
  },
];
