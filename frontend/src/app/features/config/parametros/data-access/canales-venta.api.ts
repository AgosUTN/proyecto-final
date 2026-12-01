import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import { CanalVentaDetalleDto, CanalVentaEdicionDto } from './models/canal-venta.dto';

const RECURSO = 'canales-de-venta';

/** Llamadas HTTP de canales de venta (`/api/canales-de-venta`). Catálogo fijo: sin alta ni baja. */
@Injectable({ providedIn: 'root' })
export class CanalesVentaApi {
  private readonly http = inject(HttpClient);

  /** Todos los canales en una sola página: el catálogo tiene cinco filas. */
  listarUrl(): HttpResourceRequest {
    return { url: RECURSO, params: paramsDeConsulta({ pagina: 1, tamanio: 100, orden: 'id' }) };
  }

  actualizar(id: number, dto: CanalVentaEdicionDto): Observable<CanalVentaDetalleDto> {
    return this.http
      .put<Respuesta<CanalVentaDetalleDto>>(`${RECURSO}/${id}`, dto)
      .pipe(map((r) => r.datos));
  }
}
