import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import {
  ConfiguracionEnvioDto,
  ConfiguracionEnvioEdicionDto,
  TarifaEnvioDetalleDto,
  TarifaEnvioEdicionDto,
} from './models/tarifa-envio.dto';

const RECURSO = 'tarifas-de-envio';

/** Llamadas HTTP de las tarifas de envío (`/api/tarifas-de-envio`). Catálogo fijo: sin alta ni baja. */
@Injectable({ providedIn: 'root' })
export class TarifasEnvioApi {
  private readonly http = inject(HttpClient);

  /** Las 24 provincias en una sola página, en el orden del catálogo. */
  listarUrl(): HttpResourceRequest {
    return { url: RECURSO, params: paramsDeConsulta({ pagina: 1, tamanio: 100, orden: 'id' }) };
  }

  readonly configuracionUrl = `${RECURSO}/configuracion`;

  actualizar(id: number, dto: TarifaEnvioEdicionDto): Observable<TarifaEnvioDetalleDto> {
    return this.http
      .put<Respuesta<TarifaEnvioDetalleDto>>(`${RECURSO}/${id}`, dto)
      .pipe(map((r) => r.datos));
  }

  actualizarConfiguracion(dto: ConfiguracionEnvioEdicionDto): Observable<ConfiguracionEnvioDto> {
    return this.http
      .put<Respuesta<ConfiguracionEnvioDto>>(this.configuracionUrl, dto)
      .pipe(map((r) => r.datos));
  }
}
