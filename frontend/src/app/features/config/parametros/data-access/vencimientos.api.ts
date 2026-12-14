import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { VencimientosDetalleDto, VencimientosEdicionDto } from './models/vencimientos.dto';

const RECURSO = 'configuracion-vencimientos';

/** Llamadas HTTP de la configuración de los vencimientos (`/api/configuracion-vencimientos`). Registro único. */
@Injectable({ providedIn: 'root' })
export class VencimientosApi {
  private readonly http = inject(HttpClient);

  readonly obtenerUrl = RECURSO;

  actualizar(dto: VencimientosEdicionDto): Observable<VencimientosDetalleDto> {
    return this.http.put<Respuesta<VencimientosDetalleDto>>(RECURSO, dto).pipe(map((r) => r.datos));
  }
}
