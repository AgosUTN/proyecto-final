import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import {
  AccionMasivaDto,
  ProductoAltaDto,
  ProductoEdicionDto,
  RegistroVigenciaDto,
} from './models/producto-alta.dto';
import {
  HistorialDto,
  ProductoDetalleDto,
  PublicacionTiendaDto,
  ResultadoAgregarDto,
} from './models/producto-detalle.dto';
import { ProductoFilaDto } from './models/producto-fila.dto';
import { CategoriaOpcionDto, ProveedorOpcionDto } from './models/opciones.dto';

/** Mayor tamaño de página que acepta la API: alcanza para las listas de selección. */
const TAMANIO_OPCIONES = 100;

/** Llamadas HTTP de productos (`/api/productos`) y de las listas que usa su formulario. Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class ProductosApi {
  private readonly http = inject(HttpClient);
  private readonly crud = crudApi<
    ProductoAltaDto,
    ProductoDetalleDto,
    ProductoEdicionDto,
    ProductoFilaDto
  >('productos');

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  readonly obtener = this.crud.obtener;
  readonly crear = this.crud.crear;
  readonly actualizar = this.crud.actualizar;
  readonly eliminar = this.crud.eliminar;

  /**
   * Tolerancias de compra generales (`/api/tolerancias-compra`), que el formulario muestra cuando el producto no tiene
   * tolerancias propias. Para `httpResource<Respuesta<ToleranciasGeneralesDto>>`.
   */
  readonly toleranciasGeneralesUrl = 'tolerancias-compra';

  /** Registra un precio de venta con su fecha de vigencia (CUU9.2). */
  registrarPrecio(id: number, dto: RegistroVigenciaDto): Observable<ProductoDetalleDto> {
    return this.http
      .post<Respuesta<ProductoDetalleDto>>(`productos/${id}/precios`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Registra un costo con su fecha de vigencia. */
  registrarCosto(id: number, dto: RegistroVigenciaDto): Observable<ProductoDetalleDto> {
    return this.http
      .post<Respuesta<ProductoDetalleDto>>(`productos/${id}/costos`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Activa el producto con sus variantes; la variante principal debe tener al menos una foto. */
  activar(id: number): Observable<ProductoDetalleDto> {
    return this.http
      .post<Respuesta<ProductoDetalleDto>>(`productos/${id}/activar`, {})
      .pipe(map((r) => r.datos));
  }

  /** Sube una foto a la variante: el archivo viaja tal cual, con su tipo como `Content-Type`. */
  subirFoto(id: number, varianteId: number, archivo: File): Observable<ProductoDetalleDto> {
    return this.http
      .post<Respuesta<ProductoDetalleDto>>(
        `productos/${id}/variantes/${varianteId}/fotos`,
        archivo,
        {
          headers: { 'Content-Type': archivo.type },
        },
      )
      .pipe(map((r) => r.datos));
  }

  /** Nuevo orden de las fotos de la variante: todas sus fotos, la primera con orden 1. */
  ordenarFotos(id: number, varianteId: number, ids: number[]): Observable<ProductoDetalleDto> {
    return this.http
      .put<Respuesta<ProductoDetalleDto>>(`productos/${id}/variantes/${varianteId}/fotos/orden`, {
        ids,
      })
      .pipe(map((r) => r.datos));
  }

  eliminarFoto(id: number, fotoId: number): Observable<ProductoDetalleDto> {
    return this.http
      .delete<Respuesta<ProductoDetalleDto>>(`productos/${id}/fotos/${fotoId}`)
      .pipe(map((r) => r.datos));
  }

  /** Historial de precios y costos, del más reciente al más antiguo. */
  historial(id: number): Observable<HistorialDto> {
    return this.http
      .get<Respuesta<HistorialDto>>(`productos/${id}/historial`)
      .pipe(map((r) => r.datos));
  }

  /** Asigna la misma categoría a varios productos. */
  cambiarCategoria(ids: number[], categoriaId: number): Observable<AccionMasivaDto> {
    return this.http
      .post<Respuesta<AccionMasivaDto>>('productos/cambiar-categoria', { ids, categoriaId })
      .pipe(map((r) => r.datos));
  }

  /** Desactiva varios productos. */
  desactivar(ids: number[]): Observable<AccionMasivaDto> {
    return this.http
      .post<Respuesta<AccionMasivaDto>>('productos/desactivar', { ids })
      .pipe(map((r) => r.datos));
  }

  /** Proveedores activos, para el filtro del listado. Para `httpResource<Paginado<ProveedorOpcionDto>>`. */
  proveedoresUrl(): HttpResourceRequest {
    return {
      url: 'proveedores',
      params: paramsDeConsulta({ pagina: 1, tamanio: TAMANIO_OPCIONES, orden: 'razonSocial' }),
    };
  }

  /** Categorías activas sin subcategorías, las únicas que admiten productos. Para `httpResource<Paginado<CategoriaOpcionDto>>`. */
  categoriasHojaUrl(): HttpResourceRequest {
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

  /** Categorías activas sin subcategorías que coinciden con la búsqueda (selector de referencia). */
  buscarCategoriasHoja({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<CategoriaOpcionDto>> {
    return this.http.get<Paginado<CategoriaOpcionDto>>('categorias', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'nombre', q, filtros: { hoja: 'true' } }),
    });
  }

  /** Publicación del producto en la tienda online, para `httpResource<Respuesta<PublicacionTiendaDto>>`. */
  publicacionUrl(id: number): string {
    return `tiendanube/productos/${id}`;
  }

  /**
   * Agrega los productos a la integración con Tiendanube, sin enviarlos: se publican al actualizarlos desde
   * Configuración › Integraciones. Informa los omitidos, como los servicios, con su motivo.
   */
  agregarAIntegracion(productoIds: number[]): Observable<ResultadoAgregarDto> {
    return this.http
      .post<Respuesta<ResultadoAgregarDto>>('tiendanube/publicaciones', { productoIds })
      .pipe(map((r) => r.datos));
  }

  /** Quita el producto de la integración con Tiendanube y lo elimina de la tienda si estaba publicado. */
  quitarDeIntegracion(id: number): Observable<PublicacionTiendaDto> {
    return this.http
      .delete<Respuesta<PublicacionTiendaDto>>(`tiendanube/productos/${id}`)
      .pipe(map((r) => r.datos));
  }

  /** Estado de la publicación de los productos de una página del listado; sin productos, no consulta. */
  publicacionesUrl(ids: number[]): HttpResourceRequest | undefined {
    return ids.length ? { url: 'tiendanube/productos', params: { ids: ids.join(',') } } : undefined;
  }

  /** Proveedores activos que coinciden con la búsqueda, por razón social o CUIT (selector de referencia). */
  buscarProveedores({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<ProveedorOpcionDto>> {
    return this.http.get<Paginado<ProveedorOpcionDto>>('proveedores', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'razonSocial', q }),
    });
  }
}
