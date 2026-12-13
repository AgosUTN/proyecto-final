import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import { DescuentoCreadoDto, LiquidacionAltaDto } from './models/sin-rotacion.dto';

/** Mayor tamaño de página que acepta la API: alcanza para la lista de categorías del filtro. */
const TAMANIO_OPCIONES = 100;

/**
 * Llamadas HTTP del stock sin rotación (`/api/sin-rotacion`), de las categorías del filtro y de la promoción de
 * liquidación (`/api/descuentos/liquidacion`). Sin lógica de pantalla.
 */
@Injectable({ providedIn: 'root' })
export class SinRotacionApi {
  private readonly http = inject(HttpClient);

  /** Variantes sin rotación del período, para `httpResource<SinRotacionPaginaDto>`. */
  listarUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: 'sin-rotacion', params: paramsDeConsulta(consulta) };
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

  /** Crea un descuento por variante (CUU8.2). */
  liquidar(dto: LiquidacionAltaDto): Observable<DescuentoCreadoDto[]> {
    return this.http
      .post<Respuesta<DescuentoCreadoDto[]>>('descuentos/liquidacion', dto)
      .pipe(map((r) => r.datos));
  }
}
