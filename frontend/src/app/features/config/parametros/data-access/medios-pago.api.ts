import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import { MedioPagoDetalleDto, MedioPagoEdicionDto } from './models/medio-pago.dto';

const RECURSO = 'medios-de-pago';

/** Llamadas HTTP de medios de pago (`/api/medios-de-pago`). Catálogo fijo: sin alta ni baja. */
@Injectable({ providedIn: 'root' })
export class MediosPagoApi {
  private readonly http = inject(HttpClient);

  /** Todos los medios en una sola página: el catálogo tiene cuatro filas. */
  listarUrl(): HttpResourceRequest {
    return { url: RECURSO, params: paramsDeConsulta({ pagina: 1, tamanio: 100, orden: 'id' }) };
  }

  actualizar(id: number, dto: MedioPagoEdicionDto): Observable<MedioPagoDetalleDto> {
    return this.http
      .put<Respuesta<MedioPagoDetalleDto>>(`${RECURSO}/${id}`, dto)
      .pipe(map((r) => r.datos));
  }
}
