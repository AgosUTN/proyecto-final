import { em } from "../../shared/db/orm";
import { SincronizacionTiendanube } from "./sincronizacion-tiendanube.entity";

/** Configuración de la sincronización (fila única); se crea vacía la primera vez que se consulta. */
export async function configuracionSincronizacion(): Promise<SincronizacionTiendanube> {
  const fila = await em().findOne(
    SincronizacionTiendanube,
    { id: { $gt: 0 } },
    { orderBy: { id: "asc" } },
  );
  if (fila) return fila;
  const nueva = em().create(SincronizacionTiendanube, {});
  await em().flush();
  return nueva;
}
