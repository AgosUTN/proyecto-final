import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import { CompromisoDetalleDto, CompromisoFilaDto, PagoAltaDto } from './models/compromiso.dto';

const RECURSO = 'compromisos-pago';
/** Proveedores que ofrece el filtro, incluidos los inactivos, que conservan sus compromisos. */
const TAMANIO_FILTRO = 100;

/** Llamadas HTTP de los compromisos de pago a proveedores. Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class CompromisosApi {
  private readonly http = inject(HttpClient);
  private readonly crud = crudApi<never, CompromisoDetalleDto, never, CompromisoFilaDto>(RECURSO);

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  readonly obtener = this.crud.obtener;

  /** Cuotas vencidas y por vencer, agrupadas por día. */
  vencimientosUrl(proveedorId: string): HttpResourceRequest {
    return { url: `${RECURSO}/vencimientos`, params: proveedorId ? { proveedorId } : {} };
  }

  /** Interés y total de un título al día del pago. */
  moraUrl(id: number, fecha: string): HttpResourceRequest {
    return { url: `${RECURSO}/${id}/mora`, params: { fecha } };
  }

  proveedoresUrl(): HttpResourceRequest {
    return {
      url: 'proveedores',
      params: {
        pagina: 1,
        tamanio: TAMANIO_FILTRO,
        orden: 'razonSocial',
        incluirInactivos: 'true',
      },
    };
  }

  pagar(id: number, dto: PagoAltaDto): Observable<CompromisoDetalleDto> {
    return this.accion(`${RECURSO}/${id}/pago`, dto);
  }

  abrirReclamo(id: number, motivo: string): Observable<CompromisoDetalleDto> {
    return this.accion(`${RECURSO}/${id}/reclamo`, { motivo });
  }

  resolverReclamo(id: number): Observable<CompromisoDetalleDto> {
    return this.accion(`${RECURSO}/${id}/reclamo/resolver`, {});
  }

  private accion(url: string, cuerpo: object): Observable<CompromisoDetalleDto> {
    return this.http
      .post<Respuesta<CompromisoDetalleDto>>(url, cuerpo)
      .pipe(map((respuesta) => respuesta.datos));
  }
}
