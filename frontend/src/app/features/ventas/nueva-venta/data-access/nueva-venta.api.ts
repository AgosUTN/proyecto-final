import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Paginado } from '@shared/data-access/api.types';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import { ClienteMayoristaOpcionDto } from './models/nueva-venta.dto';

/** Llamadas HTTP de Nueva venta. Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class NuevaVentaApi {
  private readonly http = inject(HttpClient);

  /** Clientes mayoristas activos que coinciden por razón social o CUIT, para el selector de referencia. */
  buscarClientes({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<ClienteMayoristaOpcionDto>> {
    return this.http.get<Paginado<ClienteMayoristaOpcionDto>>('clientes-mayoristas', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'razonSocial', q }),
    });
  }

  /** Crédito y cuotas impagas del cliente, para `httpResource<Respuesta<CuentaCorrienteDto>>`. */
  cuentaCorrienteUrl(clienteId: number): string {
    return `ventas/mayoristas/${clienteId}/cuenta-corriente`;
  }
}
