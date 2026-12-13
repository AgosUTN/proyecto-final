import { HttpResourceRequest } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';

/** Mayor tamaño de página que acepta la API: alcanza para la lista de categorías del filtro. */
const TAMANIO_OPCIONES = 100;

/** Llamadas HTTP del stock sin rotación (`/api/sin-rotacion`) y de las categorías del filtro. Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class SinRotacionApi {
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
}
