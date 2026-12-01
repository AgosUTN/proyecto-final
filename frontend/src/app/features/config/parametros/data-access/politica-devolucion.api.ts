import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import {
  PoliticaDevolucionDetalleDto,
  PoliticaDevolucionEdicionDto,
} from './models/politica-devolucion.dto';

const RECURSO = 'politica-de-devolucion';

/** Llamadas HTTP de la política de devolución (`/api/politica-de-devolucion`). Registro único. */
@Injectable({ providedIn: 'root' })
export class PoliticaDevolucionApi {
  private readonly http = inject(HttpClient);

  /** Solicitud de la política vigente, para `httpResource<Respuesta<PoliticaDevolucionDetalleDto>>`. */
  readonly obtenerUrl = RECURSO;

  actualizar(dto: PoliticaDevolucionEdicionDto): Observable<PoliticaDevolucionDetalleDto> {
    return this.http
      .put<Respuesta<PoliticaDevolucionDetalleDto>>(RECURSO, dto)
      .pipe(map((r) => r.datos));
  }
}
