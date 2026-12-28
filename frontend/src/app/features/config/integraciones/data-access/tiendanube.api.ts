import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import {
  AplicacionTiendanubeDto,
  ConexionTiendanubeDto,
  CompraTiendaDto,
  ConfiguracionSincronizacionDto,
  ResultadoImportacionDto,
  ImportacionCategoriasDto,
  SincronizacionTiendanubeDto,
} from './models/tiendanube.dto';

const RECURSO = 'tiendanube';

/** Cantidad de categorías del filtro del listado: las del catálogo entran en una página. */
const TAMANIO_OPCIONES = 100;

/**
 * Llamadas HTTP de la integración con la tienda online en Tiendanube (`/api/tiendanube`): aplicación, vinculación,
 * categorías, sincronización, productos agregados a la integración y compras de la tienda.
 */
@Injectable({ providedIn: 'root' })
export class TiendanubeApi {
  private readonly http = inject(HttpClient);

  /** Solicitud del estado de la conexión, para `httpResource<Respuesta<ConexionTiendanubeDto>>`. */
  readonly conexionUrl = `${RECURSO}/conexion`;
  /** Solicitud de la sincronización, para `httpResource<Respuesta<SincronizacionTiendanubeDto>>`. */
  readonly sincronizacionUrl = `${RECURSO}/sincronizacion`;

  /** Productos agregados a la integración, para `httpResource<Paginado<PublicacionFilaDto>>`. */
  publicacionesUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: `${RECURSO}/publicaciones`, params: paramsDeConsulta(consulta) };
  }

  /** Categorías sin subcategorías, las que tienen productos, para el filtro del listado. */
  categoriasUrl(): HttpResourceRequest {
    return {
      url: 'categorias',
      params: paramsDeConsulta({
        pagina: 1,
        tamanio: TAMANIO_OPCIONES,
        orden: 'nombre',
        filtros: { hoja: 'true' },
      }),
    };
  }

  guardarAplicacion(dto: AplicacionTiendanubeDto): Observable<ConexionTiendanubeDto> {
    return this.http
      .put<Respuesta<ConexionTiendanubeDto>>(`${RECURSO}/aplicacion`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Dirección de Tiendanube donde se autoriza la aplicación. */
  iniciarVinculacion(): Observable<string> {
    return this.http
      .post<Respuesta<{ direccion: string }>>(`${RECURSO}/conexion/vincular`, null)
      .pipe(map((r) => r.datos.direccion));
  }

  desvincular(): Observable<ConexionTiendanubeDto> {
    return this.http
      .delete<Respuesta<ConexionTiendanubeDto>>(`${RECURSO}/conexion`)
      .pipe(map((r) => r.datos));
  }

  importarCategorias(): Observable<ImportacionCategoriasDto> {
    return this.http
      .post<Respuesta<ImportacionCategoriasDto>>(`${RECURSO}/categorias/importar`, null)
      .pipe(map((r) => r.datos));
  }

  guardarSincronizacion(
    dto: ConfiguracionSincronizacionDto,
  ): Observable<SincronizacionTiendanubeDto> {
    return this.http
      .put<Respuesta<SincronizacionTiendanubeDto>>(this.sincronizacionUrl, dto)
      .pipe(map((r) => r.datos));
  }

  /** Verifica la tienda y devuelve la sincronización con el resultado. */
  verificar(): Observable<SincronizacionTiendanubeDto> {
    return this.http
      .post<Respuesta<SincronizacionTiendanubeDto>>(`${RECURSO}/verificar`, null)
      .pipe(map((r) => r.datos));
  }

  /** Solicita el envío de los productos indicados o, sin ellos, de todos los agregados. */
  enviar(productoIds?: number[]): Observable<number> {
    return this.http
      .post<Respuesta<{ solicitados: number }>>(
        `${RECURSO}/publicaciones/enviar`,
        productoIds ? { productoIds } : {},
      )
      .pipe(map((r) => r.datos.solicitados));
  }

  /** Quita el producto de la integración y lo elimina de Tiendanube si estaba publicado. */
  quitar(productoId: number): Observable<void> {
    return this.http.delete<void>(`${RECURSO}/productos/${productoId}`).pipe(map(() => undefined));
  }

  /** Guarda el precio propio de la tienda; `null` vuelve al precio de venta. */
  guardarPrecio(productoId: number, precio: number | null): Observable<void> {
    return this.http
      .put<unknown>(`${RECURSO}/productos/${productoId}/precio`, { precio })
      .pipe(map(() => undefined));
  }

  /** Compras de la tienda importadas, para `httpResource<Paginado<CompraTiendaDto>>`. */
  comprasUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: `${RECURSO}/compras`, params: paramsDeConsulta(consulta) };
  }

  /** Importa las compras modificadas desde la última importación. */
  importarCompras(): Observable<ResultadoImportacionDto> {
    return this.http
      .post<Respuesta<ResultadoImportacionDto>>(`${RECURSO}/compras/importar`, null)
      .pipe(map((r) => r.datos));
  }

  /** Lee de nuevo la compra en Tiendanube y la procesa. */
  reintentarCompra(id: number): Observable<CompraTiendaDto> {
    return this.http
      .post<Respuesta<CompraTiendaDto>>(`${RECURSO}/compras/${id}/reintentar`, null)
      .pipe(map((r) => r.datos));
  }

  /** Descarta la compra y cancela su venta pendiente. */
  descartarCompra(id: number): Observable<CompraTiendaDto> {
    return this.http
      .post<Respuesta<CompraTiendaDto>>(`${RECURSO}/compras/${id}/descartar`, null)
      .pipe(map((r) => r.datos));
  }
}
