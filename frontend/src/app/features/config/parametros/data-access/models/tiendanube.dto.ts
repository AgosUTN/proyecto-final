import { components } from '@core/http/generated/api';

/** Estado de la vinculación de la tienda online (contrato: `ConexionTiendanube`). */
export type ConexionTiendanubeDto = components['schemas']['ConexionTiendanube'];
/** Datos de la aplicación de Tiendanube que se guardan (contrato: `AplicacionTiendanube`). */
export type AplicacionTiendanubeDto = components['schemas']['AplicacionTiendanube'];
/** Resultado de importar las categorías de la tienda (contrato: `ImportacionCategoriasTiendanube`). */
export type ImportacionCategoriasDto = components['schemas']['ImportacionCategoriasTiendanube'];
/** Resultado de la vinculación con el que vuelve el navegador desde Tiendanube. */
export type ResultadoVinculacion = 'exitosa' | 'vencida' | 'rechazada' | 'no-disponible';
