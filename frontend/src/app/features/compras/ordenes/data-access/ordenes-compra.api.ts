import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ArchivoDescargado, Descargas } from '@core/http/descargas';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import {
  CierreConFaltanteDto,
  CondicionPagoOpcionDto,
  OrdenCompraAltaDto,
  OrdenCompraDetalleDto,
  OrdenCompraFilaDto,
  ProveedorDetalleDto,
  ProveedorOpcionDto,
  TipoOrdenCompra,
  VarianteElegibleDto,
} from './models/orden-compra.dto';

/** Proveedores que ofrece el filtro del listado, incluidos los inactivos, que conservan sus órdenes. */
const TAMANIO_FILTRO = 100;

/** Llamadas HTTP de órdenes de compra (`/api/ordenes-compra`). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class OrdenesCompraApi {
  private readonly http = inject(HttpClient);
  private readonly descargas = inject(Descargas);
  private readonly crud = crudApi<
    OrdenCompraAltaDto,
    OrdenCompraDetalleDto,
    never,
    OrdenCompraFilaDto
  >('ordenes-compra');

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  /** Guarda la orden, que queda emitida (estado ENVIADA). */
  readonly emitir = this.crud.crear;

  /** Cancela una orden enviada sin remitos ni facturas. */
  cancelar(id: number): Observable<OrdenCompraDetalleDto> {
    return this.http
      .post<Respuesta<OrdenCompraDetalleDto>>(`ordenes-compra/${id}/cancelar`, {})
      .pipe(map((r) => r.datos));
  }

  /** Cierra con faltante una orden parcialmente recibida (RNS-OC-07). */
  cerrarConFaltante(id: number, dto: CierreConFaltanteDto): Observable<OrdenCompraDetalleDto> {
    return this.http
      .post<Respuesta<OrdenCompraDetalleDto>>(`ordenes-compra/${id}/cerrar-con-faltante`, dto)
      .pipe(map((r) => r.datos));
  }

  /** PDF de la orden, con el nombre que informa la API (`oc-2026-0001.pdf`). Refleja su estado al pedirlo. */
  archivo(id: number): Observable<ArchivoDescargado> {
    return this.descargas.obtener(`ordenes-compra/${id}/archivo`);
  }

  /**
   * Variantes que pueden agregarse a la orden: activas, de productos activos del proveedor (RNS-OC-10) y, con `tipo`,
   * del tipo de las demás líneas. Cada una con el costo vigente de su producto.
   */
  buscarVariantes(
    { q, pagina, tamanio }: ConsultaReferencia,
    proveedorId: number,
    tipo: TipoOrdenCompra | null,
    soloBajoMinimo = false,
  ): Observable<Paginado<VarianteElegibleDto>> {
    return this.http.get<Paginado<VarianteElegibleDto>>('ordenes-compra/variantes-elegibles', {
      params: paramsDeConsulta({
        pagina,
        tamanio,
        orden: 'producto',
        q,
        filtros: {
          proveedorId: String(proveedorId),
          tipo: tipo ?? '',
          soloBajoMinimo: soloBajoMinimo ? 'true' : '',
        },
      }),
    });
  }

  /**
   * Sugerencia de reposición del proveedor (CUU5.1), para `httpResource<Respuesta<SugerenciaReposicionDto[]>>`: las
   * variantes de bienes bajo el stock mínimo, con la cantidad sugerida y el costo vigente.
   */
  sugerenciasUrl(proveedorId: number): HttpResourceRequest {
    return { url: 'ordenes-compra/sugerencias', params: { proveedorId } };
  }

  /**
   * Proveedores activos con variantes sugeridas y su cantidad, para
   * `httpResource<Respuesta<ProveedorConSugerenciasDto[]>>`.
   */
  proveedoresConSugerenciasUrl(): string {
    return 'ordenes-compra/sugerencias/proveedores';
  }

  /** Proveedores activos que coinciden con la búsqueda (selector de referencia del alta). */
  buscarProveedores({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<ProveedorOpcionDto>> {
    return this.http.get<Paginado<ProveedorOpcionDto>>('proveedores', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'razonSocial', q }),
    });
  }

  /** Detalle del proveedor elegido: plazo de entrega, monto mínimo, tasa de mora y condición habitual. */
  obtenerProveedor(id: number): Observable<ProveedorDetalleDto> {
    return this.http
      .get<Respuesta<ProveedorDetalleDto>>(`proveedores/${id}`)
      .pipe(map((r) => r.datos));
  }

  /** Proveedores del filtro del listado, para `httpResource<Paginado<ProveedorOpcionDto>>`. */
  proveedoresUrl(): HttpResourceRequest {
    return {
      url: 'proveedores',
      params: paramsDeConsulta({
        pagina: 1,
        tamanio: TAMANIO_FILTRO,
        orden: 'razonSocial',
        filtros: { incluirInactivos: 'true' },
      }),
    };
  }

  /** Condición de pago elegida, con su plan de cuotas, para `httpResource<Respuesta<CondicionPagoOpcionDto>>`. */
  condicionUrl(id: number): string {
    return `condiciones-de-pago/${id}`;
  }

  /** Condiciones de pago activas que coinciden con la búsqueda (selector de referencia del alta). */
  buscarCondicionesPago({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<CondicionPagoOpcionDto>> {
    return this.http.get<Paginado<CondicionPagoOpcionDto>>('condiciones-de-pago', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'nombre', q }),
    });
  }
}
