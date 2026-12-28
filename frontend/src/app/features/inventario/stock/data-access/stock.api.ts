import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import { AjusteStockDto, StockDetalleDto } from './models/stock.dto';

/** Mayor tamaño de página que acepta la API: alcanza para la lista de categorías del filtro. */
const TAMANIO_OPCIONES = 100;

/** Llamadas HTTP de stock (`/api/stock`) y de la lista de categorías del filtro. Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class StockApi {
  private readonly http = inject(HttpClient);

  /** Stock por variante, para `httpResource<Paginado<StockFilaDto>>`. */
  listarUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: 'stock', params: paramsDeConsulta(consulta) };
  }

  /** Cifras de la bajada, para `httpResource<Respuesta<StockResumenDto>>`. */
  resumenUrl(): string {
    return 'stock/resumen';
  }

  /** Stock de una variante con sus últimos movimientos, para `httpResource<Respuesta<StockDetalleDto>>`. */
  obtenerUrl(varianteId: number): string {
    return `stock/${varianteId}`;
  }

  /** Movimientos de stock, para `httpResource<Paginado<MovimientoStockFilaDto>>`. */
  movimientosUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: 'stock/movimientos', params: paramsDeConsulta(consulta) };
  }

  /** Registra un ajuste manual (CUU9.5) y devuelve el stock actualizado de la variante. */
  ajustar(varianteId: number, dto: AjusteStockDto): Observable<StockDetalleDto> {
    return this.http
      .post<Respuesta<StockDetalleDto>>(`stock/${varianteId}/ajustar`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Categorías sin subcategorías, las únicas que tienen productos. Para `httpResource<Paginado<CategoriaOpcionDto>>`. */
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
}
