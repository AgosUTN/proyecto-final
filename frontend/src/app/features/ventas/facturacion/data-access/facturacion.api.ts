import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Baja, Respuesta } from '@shared/data-access/api.types';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import { ComprobanteFilaDto, FacturacionLoteDto } from './models/facturacion.dto';

/** Cantidad máxima de ventas que la API factura en una misma operación. */
export const VENTAS_POR_LOTE = 50;

/** Llamadas HTTP de facturación. Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class FacturacionApi {
  private readonly http = inject(HttpClient);

  /** Comprobantes emitidos, para `httpResource<Paginado<ComprobanteFilaDto>>`. */
  comprobantesUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: 'comprobantes', params: paramsDeConsulta(consulta) };
  }

  /** Ventas pendientes de facturación, para `httpResource<Paginado<VentaFilaDto>>`. */
  pendientesUrl(consulta: PageQuery): HttpResourceRequest {
    return {
      url: 'ventas',
      params: paramsDeConsulta({
        ...consulta,
        filtros: { ...consulta.filtros, estadoFacturacion: 'PENDIENTE_FACTURACION' },
      }),
    };
  }

  /**
   * Factura hasta `VENTAS_POR_LOTE` ventas, cada una con el comprador que ya tiene registrado. Las que no pueden
   * facturarse vuelven en `rechazadas` y no impiden facturar las demás.
   */
  facturarLote(ventaIds: number[]): Observable<FacturacionLoteDto> {
    return this.http
      .post<Respuesta<FacturacionLoteDto>>('comprobantes/facturar-lote', { ventaIds })
      .pipe(map((r) => r.datos));
  }

  /**
   * Solicita a ARCA la autorización de un comprobante pendiente. Antes se autorizan los pendientes anteriores de su
   * numeración.
   */
  autorizar(comprobanteId: number): Observable<ComprobanteFilaDto> {
    return this.http
      .post<Respuesta<ComprobanteFilaDto>>(`comprobantes/${comprobanteId}/autorizar`, {})
      .pipe(map((r) => r.datos));
  }

  /**
   * Anula una factura o una nota pendiente de autorización. Antes la API consulta a ARCA su numeración: si ARCA la
   * autorizó, registra su CAE y no la anula.
   */
  anular(comprobanteId: number): Observable<Baja> {
    return this.http
      .delete<Respuesta<Baja>>(`comprobantes/${comprobanteId}`)
      .pipe(map((r) => r.datos));
  }

  /** Dirección del PDF de un comprobante, para abrirlo en otra pestaña. */
  urlDeComprobante(comprobanteId: number): string {
    return `/api/comprobantes/${comprobanteId}/archivo`;
  }
}
