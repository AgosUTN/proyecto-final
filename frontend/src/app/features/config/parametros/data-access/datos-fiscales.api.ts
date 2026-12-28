import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { DatosFiscalesDetalleDto, DatosFiscalesEdicionDto } from './models/datos-fiscales.dto';

const RECURSO = 'datos-fiscales';

/** Llamadas HTTP de los datos fiscales del negocio (`/api/datos-fiscales`). Registro único. */
@Injectable({ providedIn: 'root' })
export class DatosFiscalesApi {
  private readonly http = inject(HttpClient);

  /** Solicitud de los datos vigentes, para `httpResource<Respuesta<DatosFiscalesDetalleDto>>`. */
  readonly obtenerUrl = RECURSO;

  actualizar(dto: DatosFiscalesEdicionDto): Observable<DatosFiscalesDetalleDto> {
    return this.http
      .put<Respuesta<DatosFiscalesDetalleDto>>(RECURSO, dto)
      .pipe(map((r) => r.datos));
  }
}
