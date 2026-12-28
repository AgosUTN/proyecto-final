import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import {
  DevolucionDetalleDto,
  DevolucionFilaDto,
  EvaluacionDevolucionDto,
  RecepcionDevolucionDto,
  RechazoRecepcionDto,
  ReintegroDevolucionDto,
  SolicitudDevolucionDto,
  VentaDevolvibleDto,
} from './models/devoluciones.dto';

/** Llamadas HTTP de las devoluciones (`/api/devoluciones`). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class DevolucionesApi {
  private readonly http = inject(HttpClient);

  /** Página de devoluciones, para `httpResource<Paginado<DevolucionFilaDto>>`. */
  listarUrl(query: PageQuery): HttpResourceRequest {
    return { url: 'devoluciones', params: paramsDeConsulta(query) };
  }

  /** Detalle de una devolución, para `httpResource<Respuesta<DevolucionDetalleDto>>`. */
  obtenerUrl(id: number): string {
    return `devoluciones/${id}`;
  }

  /** Venta con lo que queda por devolver de cada línea, para `httpResource<Respuesta<VentaParaDevolverDto>>`. */
  ventaUrl(ventaId: number): string {
    return `devoluciones/ventas/${ventaId}`;
  }

  /** Ventas que admiten una solicitud, con la firma de la fuente del selector de referencia. */
  buscarVentas({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<VentaDevolvibleDto>> {
    return this.http.get<Paginado<VentaDevolvibleDto>>('devoluciones/ventas', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'fechaVenta', direccion: 'desc', q }),
    });
  }

  solicitar(dto: SolicitudDevolucionDto): Observable<DevolucionFilaDto[]> {
    return this.http
      .post<Respuesta<DevolucionFilaDto[]>>('devoluciones', dto)
      .pipe(map((r) => r.datos));
  }

  evaluar(id: number, dto: EvaluacionDevolucionDto): Observable<DevolucionDetalleDto> {
    return this.accion(id, 'evaluar', dto);
  }

  recibir(id: number, dto: RecepcionDevolucionDto): Observable<DevolucionDetalleDto> {
    return this.accion(id, 'recibir', dto);
  }

  rechazarEnRecepcion(id: number, dto: RechazoRecepcionDto): Observable<DevolucionDetalleDto> {
    return this.accion(id, 'rechazar-recepcion', dto);
  }

  procesar(id: number, dto: ReintegroDevolucionDto): Observable<DevolucionDetalleDto> {
    return this.accion(id, 'procesar', dto);
  }

  /** Resuelve el reintegro pendiente: lo solicita de nuevo al procesador o registra otro método. */
  reintegrar(id: number, dto: ReintegroDevolucionDto): Observable<DevolucionDetalleDto> {
    return this.accion(id, 'reintegrar', dto);
  }

  emitirNota(id: number): Observable<DevolucionDetalleDto> {
    return this.accion(id, 'nota-credito', {});
  }

  private accion(id: number, nombre: string, cuerpo: object): Observable<DevolucionDetalleDto> {
    return this.http
      .post<Respuesta<DevolucionDetalleDto>>(`devoluciones/${id}/${nombre}`, cuerpo)
      .pipe(map((r) => r.datos));
  }
}
