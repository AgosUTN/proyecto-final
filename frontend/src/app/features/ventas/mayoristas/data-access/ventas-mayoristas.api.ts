import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import {
  VarianteDto,
  VentaDetalleDto,
  VentaMayoristaAltaDto,
} from './models/ventas-mayoristas.dto';

/** Cantidad de variantes que ofrece la búsqueda. */
const RESULTADOS_DE_BUSQUEDA = 12;

/** Llamadas HTTP de las ventas a clientes mayoristas (CUU7.2 a 7.5). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class VentasMayoristasApi {
  private readonly http = inject(HttpClient);

  /** Datos fiscales del negocio, para `httpResource<Respuesta<DatosFiscalesDto>>`. */
  readonly datosFiscalesUrl = 'datos-fiscales';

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

  /** Variantes activas que coinciden con el texto, con su precio vigente y su stock. */
  buscarVariantes(texto: string): Observable<VarianteDto[]> {
    const params = paramsDeConsulta({
      pagina: 1,
      tamanio: RESULTADOS_DE_BUSQUEDA,
      orden: 'producto',
      q: texto,
      filtros: { activo: 'true' },
    });
    return this.http.get<Paginado<VarianteDto>>('stock', { params }).pipe(map((r) => r.datos));
  }

  /** Registra la venta con sus cuotas pactadas (CUU7.4). */
  registrar(dto: VentaMayoristaAltaDto): Observable<VentaDetalleDto> {
    return this.http
      .post<Respuesta<VentaDetalleDto>>('ventas/mayoristas', dto)
      .pipe(map((r) => r.datos));
  }

  /** Registra el cobro de una cuota (CUU7.5). Un monto menor que su saldo es un cobro parcial. */
  cobrarCuota(ventaId: number, cuotaId: number, monto: number): Observable<VentaDetalleDto> {
    return this.http
      .post<Respuesta<VentaDetalleDto>>(`ventas/${ventaId}/cuotas/${cuotaId}/cobrar`, { monto })
      .pipe(map((r) => r.datos));
  }
}
