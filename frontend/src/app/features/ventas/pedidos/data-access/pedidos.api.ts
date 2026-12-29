import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import {
  BultoAltaDto,
  BultoPropuestoDto,
  CompraTiendaDto,
  DespachoDto,
  PedidoDetalleDto,
  PedidoEdicionDto,
} from './models/pedidos.dto';

/** Acciones que cambian el estado de un pedido (RNS-ENV-02), con el nombre de su ruta. */
export type AccionPedido = 'preparar' | 'entregar' | 'no-entregado' | 'reintentar';

/** Llamadas HTTP de los pedidos (`/api/pedidos`). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class PedidosApi {
  private readonly http = inject(HttpClient);

  /** Página de pedidos, para `httpResource<Paginado<PedidoFilaDto>>`. */
  listarUrl(query: PageQuery): HttpResourceRequest {
    return { url: 'pedidos', params: paramsDeConsulta(query) };
  }

  /** Detalle de un pedido, para `httpResource<Respuesta<PedidoDetalleDto>>`. */
  obtenerUrl(id: number): string {
    return `pedidos/${id}`;
  }

  /**
   * Compra de la tienda online de la venta del pedido, con lo informado a Tiendanube, para
   * `httpResource<Respuesta<CompraTiendaDto | null>>`. Solo en los pedidos de la tienda.
   */
  compraTiendaUrl(ventaId: number): string {
    return `tiendanube/compras/venta/${ventaId}`;
  }

  /** Informa a Tiendanube en el momento los avisos pendientes de la compra («Reintentar ahora»). */
  informarEnvio(compraId: number): Observable<CompraTiendaDto> {
    return this.http
      .post<Respuesta<CompraTiendaDto>>(`tiendanube/compras/${compraId}/informar-envio`, null)
      .pipe(map((r) => r.datos));
  }

  /** Bulto que propone la preparación (RNS-ENV-15). */
  bultoPropuesto(id: number): Observable<BultoPropuestoDto> {
    return this.http
      .get<Respuesta<BultoPropuestoDto>>(`pedidos/${id}/bulto-propuesto`)
      .pipe(map((r) => r.datos));
  }

  reemplazarBultos(id: number, bultos: BultoAltaDto[]): Observable<PedidoDetalleDto> {
    return this.http
      .put<Respuesta<PedidoDetalleDto>>(`pedidos/${id}/bultos`, { bultos })
      .pipe(map((r) => r.datos));
  }

  actualizar(id: number, dto: PedidoEdicionDto): Observable<PedidoDetalleDto> {
    return this.http
      .put<Respuesta<PedidoDetalleDto>>(`pedidos/${id}`, dto)
      .pipe(map((r) => r.datos));
  }

  despachar(id: number, dto: DespachoDto): Observable<PedidoDetalleDto> {
    return this.http
      .post<Respuesta<PedidoDetalleDto>>(`pedidos/${id}/despachar`, dto)
      .pipe(map((r) => r.datos));
  }

  cambiarEstado(id: number, accion: AccionPedido): Observable<PedidoDetalleDto> {
    return this.http
      .post<Respuesta<PedidoDetalleDto>>(`pedidos/${id}/${accion}`, {})
      .pipe(map((r) => r.datos));
  }
}
