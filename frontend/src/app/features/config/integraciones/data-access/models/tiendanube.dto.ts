import { components } from '@core/http/generated/api';

/** Estado de la vinculación de la tienda online (contrato: `ConexionTiendanube`). */
export type ConexionTiendanubeDto = components['schemas']['ConexionTiendanube'];
/** Datos de la aplicación de Tiendanube que se guardan (contrato: `AplicacionTiendanube`). */
export type AplicacionTiendanubeDto = components['schemas']['AplicacionTiendanube'];
/** Resultado de importar las categorías de la tienda (contrato: `ImportacionCategoriasTiendanube`). */
export type ImportacionCategoriasDto = components['schemas']['ImportacionCategoriasTiendanube'];
/** Resultado de la vinculación con el que vuelve el navegador desde Tiendanube. */
export type ResultadoVinculacion = 'exitosa' | 'vencida' | 'rechazada' | 'no-disponible';

/** Parámetros y estado de la sincronización automática (contrato: `SincronizacionTiendanube`). */
export type SincronizacionTiendanubeDto = components['schemas']['SincronizacionTiendanube'];
/** Parámetros de la sincronización que se guardan (contrato: `ConfiguracionSincronizacionTiendanube`). */
export type ConfiguracionSincronizacionDto =
  components['schemas']['ConfiguracionSincronizacionTiendanube'];
/** Resultado de la última verificación de la tienda (contrato: `VerificacionTiendanube`). */
export type VerificacionTiendanubeDto = components['schemas']['VerificacionTiendanube'];
/** Fila del listado de productos agregados a la integración (contrato: `PublicacionTiendanubeFila`). */
export type PublicacionFilaDto = components['schemas']['PublicacionTiendanubeFila'];
/** Estado de una publicación en la tienda. */
export type EstadoPublicacion = PublicacionFilaDto['estado'];
/** Frecuencias admitidas para la sincronización automática, en minutos. */
export type FrecuenciaSincronizacion = NonNullable<
  ConfiguracionSincronizacionDto['frecuenciaMinutos']
>;
/** Categoría para el filtro del listado (contrato: `CategoriaFila`). */
export type CategoriaOpcionDto = components['schemas']['CategoriaFila'];
/** Compra de la tienda importada como venta (contrato: `CompraTiendanube`). */
export type CompraTiendaDto = components['schemas']['CompraTiendanube'];
/** Estado de una compra de la tienda. */
export type EstadoCompraTienda = CompraTiendaDto['estado'];
/** Resultado de una importación de compras (contrato: `ResultadoImportacionTiendanube`). */
export type ResultadoImportacionDto = components['schemas']['ResultadoImportacionTiendanube'];
