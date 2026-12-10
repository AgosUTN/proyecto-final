import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import {
  ToleranciasCompraDetalleDto,
  ToleranciasCompraEdicionDto,
} from './models/tolerancias-compra.dto';

const RECURSO = 'tolerancias-compra';

/** Llamadas HTTP de las tolerancias de compra generales (`/api/tolerancias-compra`). Registro único. */
@Injectable({ providedIn: 'root' })
export class ToleranciasCompraApi {
  private readonly http = inject(HttpClient);

  /** Solicitud de las tolerancias vigentes, para `httpResource<Respuesta<ToleranciasCompraDetalleDto>>`. */
  readonly obtenerUrl = RECURSO;

  actualizar(dto: ToleranciasCompraEdicionDto): Observable<ToleranciasCompraDetalleDto> {
    return this.http
      .put<Respuesta<ToleranciasCompraDetalleDto>>(RECURSO, dto)
      .pipe(map((r) => r.datos));
  }
}
