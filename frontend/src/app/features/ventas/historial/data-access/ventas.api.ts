import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { MedioPago } from '@core/estados/nombres';
import { Respuesta } from '@shared/data-access/api.types';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import {
  ComprobanteDto,
  DatosFiscalesDto,
  ReceptorDto,
  VentaDetalleDto,
} from './models/ventas.dto';

/** Mayor tamaño de página que acepta la API: alcanza para los vendedores del filtro y los movimientos de una venta. */
const TAMANIO_MAXIMO = 100;

/** Llamadas HTTP del historial de ventas. Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class VentasApi {
  private readonly http = inject(HttpClient);

  /** Ventas de la página consultada, para `httpResource<Paginado<VentaFilaDto>>`. */
  listarUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: 'ventas', params: paramsDeConsulta(consulta) };
  }

  /** Usuarios que registraron al menos una venta, para `httpResource<Paginado<VendedorDto>>`. */
  vendedoresUrl(): HttpResourceRequest {
    return {
      url: 'ventas/vendedores',
      params: paramsDeConsulta({ pagina: 1, tamanio: TAMANIO_MAXIMO, orden: 'nombreUsuario' }),
    };
  }

  /**
   * Compra de la tienda online que registró la venta, para `httpResource<Respuesta<CompraTiendaDto | null>>`. Solo
   * corresponde a las ventas del canal de la tienda online (decisiones de implementación, `COMPRA_TIENDANUBE`).
   */
  compraTiendaUrl(ventaId: number): string {
    return `tiendanube/compras/venta/${ventaId}`;
  }

  /**
   * Movimientos de stock que originó una venta, del más antiguo al más reciente: su salida y, si se canceló, su
   * reversión (RNS-MOV-08). Para `httpResource<Paginado<MovimientoDeVentaDto>>`; exige el permiso de consultar stock.
   */
  movimientosUrl(ventaId: number): HttpResourceRequest {
    return {
      url: 'stock/movimientos',
      params: paramsDeConsulta({
        pagina: 1,
        tamanio: TAMANIO_MAXIMO,
        orden: 'fecha',
        direccion: 'asc',
        filtros: { ventaId: String(ventaId) },
      }),
    };
  }

  /** Venta con su detalle, para `httpResource<Respuesta<VentaDetalleDto>>`. */
  obtenerUrl(id: number): string {
    return `ventas/${id}`;
  }

  /** Consulta el resultado del cobro en proceso. Si fue rechazado, falla con `VENTA_COBRO_RECHAZADO`. */
  confirmarCobro(ventaId: number): Observable<VentaDetalleDto> {
    return this.http
      .post<Respuesta<VentaDetalleDto>>(`ventas/${ventaId}/confirmar-cobro`, {})
      .pipe(map((r) => r.datos));
  }

  /** Cobra con otro medio una venta pendiente cuyo cobro fue rechazado (CUU1.2, camino 2.a). */
  cambiarMedioPago(ventaId: number, medioPago: MedioPago): Observable<VentaDetalleDto> {
    return this.http
      .post<Respuesta<VentaDetalleDto>>(`ventas/${ventaId}/cambiar-medio-de-pago`, { medioPago })
      .pipe(map((r) => r.datos));
  }

  cancelar(ventaId: number): Observable<VentaDetalleDto> {
    return this.http
      .post<Respuesta<VentaDetalleDto>>(`ventas/${ventaId}/cancelar`, {})
      .pipe(map((r) => r.datos));
  }

  /** Datos fiscales del negocio: de ahí sale el importe desde el que la factura identifica al comprador. */
  datosFiscales(): Observable<DatosFiscalesDto> {
    return this.http.get<Respuesta<DatosFiscalesDto>>('datos-fiscales').pipe(map((r) => r.datos));
  }

  /**
   * Emite la factura de una venta. Con `receptor`, esos datos reemplazan a los del comprador registrados en la venta;
   * sin él, la factura sale con los que ya tiene.
   */
  facturar(ventaId: number, receptor?: ReceptorDto): Observable<ComprobanteDto> {
    return this.http
      .post<Respuesta<ComprobanteDto>>('comprobantes/facturar', {
        ventaId,
        ...(receptor ? { receptor } : {}),
      })
      .pipe(map((r) => r.datos));
  }

  /** Solicita a ARCA la autorización de un comprobante pendiente de la venta. */
  autorizarComprobante(comprobanteId: number): Observable<ComprobanteDto> {
    return this.http
      .post<Respuesta<ComprobanteDto>>(`comprobantes/${comprobanteId}/autorizar`, {})
      .pipe(map((r) => r.datos));
  }

  /** Anula un comprobante de la venta pendiente de autorización, después de consultar a ARCA su numeración. */
  anularComprobante(comprobanteId: number): Observable<void> {
    return this.http.delete(`comprobantes/${comprobanteId}`).pipe(map(() => undefined));
  }

  /** Emite de nuevo la nota de crédito por el saldo de una venta cancelada, después de anular la anterior. */
  emitirNotaDeCancelacion(ventaId: number): Observable<ComprobanteDto> {
    return this.http
      .post<Respuesta<ComprobanteDto>>('comprobantes/nota-cancelacion', { ventaId })
      .pipe(map((r) => r.datos));
  }

  /** Dirección del PDF de un comprobante, para abrirlo en otra pestaña. */
  urlDeComprobante(comprobanteId: number): string {
    return `/api/comprobantes/${comprobanteId}/archivo`;
  }
}
