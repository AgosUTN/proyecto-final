import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import {
  CategoriaOpcionDto,
  DescuentoAltaDto,
  DescuentoDetalleDto,
  DescuentoEdicionDto,
  DescuentoFilaDto,
  ProductoOpcionDto,
  VarianteOpcionDto,
} from './models/descuento.dto';

/**
 * Llamadas HTTP de descuentos (`/api/descuentos`): alta, edición y cancelación, sin baja. Incluye las búsquedas del
 * alcance (categorías, productos y variantes), que la API ofrece con el permiso de editar descuentos.
 */
@Injectable({ providedIn: 'root' })
export class DescuentosApi {
  private readonly http = inject(HttpClient);
  private readonly crud = crudApi<
    DescuentoAltaDto,
    DescuentoDetalleDto,
    DescuentoEdicionDto,
    DescuentoFilaDto
  >('descuentos');

  readonly listarUrl = this.crud.listarUrl;
  readonly obtener = this.crud.obtener;
  readonly crear = this.crud.crear;
  readonly actualizar = this.crud.actualizar;

  /** El descuento deja de regir en el acto; la cancelación no se revierte. */
  cancelar(id: number): Observable<DescuentoDetalleDto> {
    return this.http
      .post<Respuesta<DescuentoDetalleDto>>(`descuentos/${id}/cancelar`, {})
      .pipe(map((r) => r.datos));
  }

  /** Categorías activas de todos los niveles: un descuento de categoría alcanza a sus subcategorías. */
  buscarCategorias({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<CategoriaOpcionDto>> {
    return this.http.get<Paginado<CategoriaOpcionDto>>('categorias', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'nombre', q }),
    });
  }

  /** Productos activos de tipo bien: un servicio no se vende ni admite descuentos. */
  buscarProductos({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<ProductoOpcionDto>> {
    return this.http.get<Paginado<ProductoOpcionDto>>('productos', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'nombre', q, filtros: { tipo: 'BIEN' } }),
    });
  }

  /** Variantes activas, por producto o SKU. */
  buscarVariantes({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<VarianteOpcionDto>> {
    return this.http.get<Paginado<VarianteOpcionDto>>('stock', {
      params: paramsDeConsulta({
        pagina,
        tamanio,
        orden: 'producto',
        q,
        filtros: { activo: 'true' },
      }),
    });
  }
}
