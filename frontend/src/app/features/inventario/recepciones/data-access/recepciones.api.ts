import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ArchivoDescargado, Descargas } from '@core/http/descargas';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import {
  FacturaPorRecibirDto,
  OrdenPorRecibirDto,
  ProveedorOpcionDto,
  RecepcionAltaDto,
  RecepcionDetalleDto,
  RecepcionFilaDto,
  ResolucionDto,
  VarianteProveedorDto,
} from './models/recepcion.dto';

/** Proveedores que ofrece el filtro de los listados, incluidos los inactivos, que conservan sus recepciones. */
const TAMANIO_FILTRO = 100;

/** Llamadas HTTP de recepciones de mercadería (`/api/recepciones`). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class RecepcionesApi {
  private readonly http = inject(HttpClient);
  private readonly descargas = inject(Descargas);
  private readonly crud = crudApi<RecepcionAltaDto, RecepcionDetalleDto, never, RecepcionFilaDto>(
    'recepciones',
  );

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  /** Registra la recepción, que queda definitiva: las unidades conformes entran al stock. */
  readonly registrar = this.crud.crear;

  /** Incidencias sin resolver, para `httpResource<Paginado<IncidenciaDto>>`. */
  incidenciasUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: 'recepciones/incidencias', params: paramsDeConsulta(consulta) };
  }

  /** Resuelve la incidencia de una línea. Una sola vez: la resolución no se modifica. */
  resolver(lineaId: number, dto: ResolucionDto): Observable<RecepcionDetalleDto> {
    return this.http
      .post<Respuesta<RecepcionDetalleDto>>(`recepciones/lineas/${lineaId}/resolucion`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Adjunta el remito escaneado: el archivo viaja tal cual, con su tipo como `Content-Type`. */
  adjuntarRemito(id: number, archivo: File): Observable<RecepcionDetalleDto> {
    return this.http
      .post<Respuesta<RecepcionDetalleDto>>(`recepciones/${id}/remito`, archivo, {
        headers: { 'Content-Type': archivo.type },
      })
      .pipe(map((r) => r.datos));
  }

  /** Archivo del remito, con el nombre que informa la API (`remito-0001-00004521.pdf`). */
  archivoRemito(id: number): Observable<ArchivoDescargado> {
    return this.descargas.obtener(`recepciones/${id}/remito/archivo`);
  }

  /** Órdenes del proveedor que pueden recibir un remito, con sus líneas (selector de referencia del alta). */
  buscarOrdenes(
    { q, pagina, tamanio }: ConsultaReferencia,
    proveedorId: number,
  ): Observable<Paginado<OrdenPorRecibirDto>> {
    return this.http.get<Paginado<OrdenPorRecibirDto>>('recepciones/ordenes-por-recibir', {
      params: paramsDeConsulta({
        pagina,
        tamanio,
        q,
        filtros: { proveedorId: String(proveedorId) },
      }),
    });
  }

  /** Facturas del proveedor que llegaron antes que su remito, con lo que les falta cubrir (selector del alta). */
  buscarFacturas(
    { q, pagina, tamanio }: ConsultaReferencia,
    proveedorId: number,
  ): Observable<Paginado<FacturaPorRecibirDto>> {
    return this.http.get<Paginado<FacturaPorRecibirDto>>('recepciones/facturas-por-recibir', {
      params: paramsDeConsulta({
        pagina,
        tamanio,
        q,
        filtros: { proveedorId: String(proveedorId) },
      }),
    });
  }

  /** Variantes activas de bienes del proveedor, para agregar una que no figura en las órdenes (RNS-REC-04). */
  buscarVariantes(
    { q, pagina, tamanio }: ConsultaReferencia,
    proveedorId: number,
  ): Observable<Paginado<VarianteProveedorDto>> {
    return this.http.get<Paginado<VarianteProveedorDto>>('recepciones/variantes', {
      params: paramsDeConsulta({
        pagina,
        tamanio,
        orden: 'producto',
        q,
        filtros: { proveedorId: String(proveedorId) },
      }),
    });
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

  /** Proveedores del filtro de los listados, para `httpResource<Paginado<ProveedorOpcionDto>>`. */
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
}
