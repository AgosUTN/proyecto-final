import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { MedioPago } from '@core/estados/nombres';
import { ConsultaEnvio, PropuestaEnvio } from '@core/ventas/envio';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import {
  ComprobanteDto,
  DescuentoVigenteDto,
  VarianteDto,
  VentaAltaDto,
  VentaDto,
} from './models/redes-sociales.dto';

/** Llamadas HTTP de la venta por redes sociales. Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class RedesSocialesApi {
  private readonly http = inject(HttpClient);

  /** Datos fiscales del negocio, para `httpResource<Respuesta<DatosFiscalesDto>>`. */
  readonly datosFiscalesUrl = 'datos-fiscales';

  /** Medios de pago del catálogo, para `httpResource<Paginado<MedioPagoDto>>`. */
  mediosPagoUrl(): HttpResourceRequest {
    return {
      url: 'medios-de-pago',
      params: paramsDeConsulta({ pagina: 1, tamanio: 100, orden: 'id' }),
    };
  }

  /** Canales de venta del catálogo, para `httpResource<Paginado<CanalVentaDto>>`. */
  canalesUrl(): HttpResourceRequest {
    return {
      url: 'canales-de-venta',
      params: paramsDeConsulta({ pagina: 1, tamanio: 100, orden: 'id' }),
    };
  }

  /** Variantes activas que coinciden con la consulta, con su precio vigente y su stock (selector de referencia). */
  buscarVariantes(consulta: ConsultaReferencia): Observable<Paginado<VarianteDto>> {
    const params = paramsDeConsulta({
      pagina: consulta.pagina,
      tamanio: consulta.tamanio,
      orden: 'producto',
      q: consulta.q,
      filtros: { activo: 'true' },
    });
    return this.http.get<Paginado<VarianteDto>>('stock', { params });
  }

  /** Promoción vigente para una variante y una cantidad. Sin precio, rige el precio vigente del producto. */
  descuentoVigente(
    varianteId: number,
    cantidad: number,
    precioUnitario: number | null,
  ): Observable<DescuentoVigenteDto> {
    const params: Record<string, number> = { varianteId, cantidad };
    if (precioUnitario !== null) params['precioUnitario'] = precioUnitario;
    return this.http
      .get<Respuesta<DescuentoVigenteDto>>('ventas/descuento-vigente', { params })
      .pipe(map((r) => r.datos));
  }

  registrar(dto: VentaAltaDto): Observable<VentaDto> {
    return this.http.post<Respuesta<VentaDto>>('ventas', dto).pipe(map((r) => r.datos));
  }

  /** Consulta el resultado del cobro en proceso. Si fue rechazado, falla con `VENTA_COBRO_RECHAZADO`. */
  confirmarCobro(ventaId: number): Observable<VentaDto> {
    return this.http
      .post<Respuesta<VentaDto>>(`ventas/${ventaId}/confirmar-cobro`, {})
      .pipe(map((r) => r.datos));
  }

  /** Cobra con otro medio una venta pendiente cuyo cobro fue rechazado. */
  cambiarMedioPago(ventaId: number, medioPago: MedioPago): Observable<VentaDto> {
    return this.http
      .post<Respuesta<VentaDto>>(`ventas/${ventaId}/cambiar-medio-de-pago`, { medioPago })
      .pipe(map((r) => r.datos));
  }

  cancelar(ventaId: number): Observable<VentaDto> {
    return this.http
      .post<Respuesta<VentaDto>>(`ventas/${ventaId}/cancelar`, {})
      .pipe(map((r) => r.datos));
  }

  /** Emite la factura de una venta completada, con el comprador que ya tiene registrado. */
  facturar(ventaId: number): Observable<ComprobanteDto> {
    return this.http
      .post<Respuesta<ComprobanteDto>>('comprobantes/facturar', { ventaId })
      .pipe(map((r) => r.datos));
  }

  /** Dirección del PDF de un comprobante, para abrirlo en otra pestaña. */
  urlDeComprobante(comprobanteId: number): string {
    return `/api/comprobantes/${comprobanteId}/archivo`;
  }

  /** Costo de envío que propone la tarifa de la provincia de destino (decisiones de implementación, TARIFA_ENVIO). */
  propuestaEnvio(consulta: ConsultaEnvio): Observable<PropuestaEnvio> {
    const params = { provincia: consulta.provincia, totalSinEnvio: consulta.totalSinEnvio };
    return this.http
      .get<Respuesta<PropuestaEnvio>>('tarifas-de-envio/propuesta', { params })
      .pipe(map((r) => r.datos));
  }
}
