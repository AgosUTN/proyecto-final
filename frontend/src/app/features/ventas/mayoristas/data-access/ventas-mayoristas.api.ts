import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ConsultaEnvio, PropuestaEnvio } from '@core/ventas/envio';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import {
  CuotaCobradaDto,
  CuotaCobroDto,
  ReciboDto,
  VarianteDto,
  VentaDetalleDto,
  VentaMayoristaAltaDto,
} from './models/ventas-mayoristas.dto';

/** Llamadas HTTP de las ventas a clientes mayoristas (CUU7.2 a 7.5). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class VentasMayoristasApi {
  private readonly http = inject(HttpClient);

  /** Datos fiscales del negocio, para `httpResource<Respuesta<DatosFiscalesDto>>`. */
  readonly datosFiscalesUrl = 'datos-fiscales';

  /** Datos del cliente, para `httpResource<Respuesta<ClienteMayoristaDetalleDto>>`: su dirección de entrega. */
  clienteUrl(clienteId: number): string {
    return `clientes-mayoristas/${clienteId}`;
  }

  /** Crédito y cuotas impagas del cliente, para `httpResource<Respuesta<CuentaCorrienteDto>>`. */
  cuentaCorrienteUrl(clienteId: number): string {
    return `ventas/mayoristas/${clienteId}/cuenta-corriente`;
  }

  /** Compras del cliente, de la más reciente a la más antigua, para `httpResource<Paginado<VentaFilaDto>>`. */
  comprasUrl(clienteId: number, pagina: number, tamanio: number): HttpResourceRequest {
    return {
      url: 'ventas',
      params: paramsDeConsulta({
        pagina,
        tamanio,
        orden: 'fecha',
        direccion: 'desc',
        filtros: { clienteMayoristaId: String(clienteId) },
      }),
    };
  }

  /** Medios de pago del catálogo, para `httpResource<Paginado<MedioPagoDto>>`. */
  mediosPagoUrl(): HttpResourceRequest {
    return {
      url: 'medios-de-pago',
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

  /** Registra la venta con sus cuotas pactadas (CUU7.4). */
  registrar(dto: VentaMayoristaAltaDto): Observable<VentaDetalleDto> {
    return this.http
      .post<Respuesta<VentaDetalleDto>>('ventas/mayoristas', dto)
      .pipe(map((r) => r.datos));
  }

  /** Registra el cobro de una cuota (CUU7.5) y emite su recibo. Un monto menor que su saldo es un cobro parcial. */
  cobrarCuota(ventaId: number, cuotaId: number, dto: CuotaCobroDto): Observable<CuotaCobradaDto> {
    return this.http
      .post<Respuesta<CuotaCobradaDto>>(`ventas/${ventaId}/cuotas/${cuotaId}/cobrar`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Recibos del cliente, del más reciente al más antiguo, para `httpResource<Paginado<ReciboDto>>`. */
  recibosUrl(clienteId: number, pagina: number, tamanio: number): HttpResourceRequest {
    return {
      url: 'recibos',
      params: paramsDeConsulta({
        pagina,
        tamanio,
        orden: 'fecha',
        direccion: 'desc',
        filtros: { clienteMayoristaId: String(clienteId) },
      }),
    };
  }

  /** Anula el recibo: la cuota vuelve a adeudar el importe cobrado. */
  anularRecibo(reciboId: number): Observable<ReciboDto> {
    return this.http
      .post<Respuesta<ReciboDto>>(`recibos/${reciboId}/anular`, {})
      .pipe(map((r) => r.datos));
  }

  /** Dirección del PDF de un recibo, para abrirlo en otra pestaña. */
  urlDeRecibo(reciboId: number): string {
    return `/api/recibos/${reciboId}/archivo`;
  }
  /** Costo de envío que propone la tarifa de la provincia de entrega (decisiones de implementación, TARIFA_ENVIO). */
  propuestaEnvio(consulta: ConsultaEnvio): Observable<PropuestaEnvio> {
    const params = { provincia: consulta.provincia, totalSinEnvio: consulta.totalSinEnvio };
    return this.http
      .get<Respuesta<PropuestaEnvio>>('tarifas-de-envio/propuesta', { params })
      .pipe(map((r) => r.datos));
  }
}
