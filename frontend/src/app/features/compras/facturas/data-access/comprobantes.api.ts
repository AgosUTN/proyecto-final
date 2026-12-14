import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ArchivoDescargado, Descargas } from '@core/http/descargas';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import {
  ComprobanteDetalleDto,
  ComprobanteFilaDto,
  CondicionPagoDto,
  FacturaAltaDto,
  NotaCreditoAltaDto,
  OrdenPorFacturarDto,
  PropuestaDto,
  ProveedorOpcionDto,
  RemitoPorFacturarDto,
  VarianteElegibleDto,
} from './models/comprobante.dto';

/** Proveedores que ofrece el filtro del listado, incluidos los inactivos, que conservan sus comprobantes. */
const TAMANIO_FILTRO = 100;

/** Llamadas HTTP de las facturas y las notas de crédito de proveedores. Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class ComprobantesProveedorApi {
  private readonly http = inject(HttpClient);
  private readonly descargas = inject(Descargas);
  private readonly crud = crudApi<FacturaAltaDto, ComprobanteDetalleDto, never, ComprobanteFilaDto>(
    'comprobantes-proveedor',
  );

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  readonly obtener = this.crud.obtener;
  readonly registrarFactura = this.crud.crear;

  registrarNota(dto: NotaCreditoAltaDto): Observable<ComprobanteDetalleDto> {
    return this.accion('comprobantes-proveedor/notas-credito', dto);
  }

  /** Anula una factura o una nota de crédito. No puede deshacerse y su número no vuelve a registrarse. */
  anular(id: number): Observable<ComprobanteDetalleDto> {
    return this.accion(`comprobantes-proveedor/${id}/anular`, {});
  }

  /** Adjunta el comprobante escaneado: el archivo viaja tal cual, con su tipo como `Content-Type`. */
  adjuntar(id: number, archivo: File): Observable<ComprobanteDetalleDto> {
    return this.http
      .post<Respuesta<ComprobanteDetalleDto>>(`comprobantes-proveedor/${id}/archivo`, archivo, {
        headers: { 'Content-Type': archivo.type },
      })
      .pipe(map((r) => r.datos));
  }

  archivo(id: number): Observable<ArchivoDescargado> {
    return this.descargas.obtener(`comprobantes-proveedor/${id}/archivo`);
  }

  /** Letra, tolerancia total, tasa de mora y condición habitual que propone el alta según el proveedor. */
  propuesta(proveedorId: number): Observable<PropuestaDto> {
    return this.http
      .get<Respuesta<PropuestaDto>>('comprobantes-proveedor/propuesta', { params: { proveedorId } })
      .pipe(map((r) => r.datos));
  }

  /** Órdenes del proveedor con líneas por facturar: de bienes sin remito o de servicios. */
  buscarOrdenes(
    consulta: ConsultaReferencia,
    proveedorId: number,
  ): Observable<Paginado<OrdenPorFacturarDto>> {
    return this.deProveedor('comprobantes-proveedor/ordenes-por-facturar', consulta, proveedorId);
  }

  /** Remitos del proveedor con mercadería sin factura. */
  buscarRemitos(
    consulta: ConsultaReferencia,
    proveedorId: number,
  ): Observable<Paginado<RemitoPorFacturarDto>> {
    return this.deProveedor('comprobantes-proveedor/remitos-por-facturar', consulta, proveedorId);
  }

  /** Facturas no anuladas del proveedor, las que admiten una nota de crédito. */
  buscarFacturas(
    { q, pagina, tamanio }: ConsultaReferencia,
    proveedorId: number,
  ): Observable<Paginado<ComprobanteFilaDto>> {
    return this.crud.listar({
      pagina,
      tamanio,
      orden: 'fecha',
      direccion: 'desc',
      q,
      filtros: { proveedorId: String(proveedorId), tipo: 'FACTURA', soloVigentes: 'true' },
    });
  }

  /** Variantes activas del proveedor, para una línea que no figura en la orden o de una factura sin orden. */
  buscarVariantes(
    { q, pagina, tamanio }: ConsultaReferencia,
    proveedorId: number,
    tipo: VarianteElegibleDto['tipo'],
  ): Observable<Paginado<VarianteElegibleDto>> {
    return this.http.get<Paginado<VarianteElegibleDto>>('ordenes-compra/variantes-elegibles', {
      params: paramsDeConsulta({
        pagina,
        tamanio,
        orden: 'producto',
        q,
        filtros: { proveedorId: String(proveedorId), tipo },
      }),
    });
  }

  /** Proveedores que coinciden con la búsqueda. Una nota de crédito también se registra con uno inactivo. */
  buscarProveedores(
    { q, pagina, tamanio }: ConsultaReferencia,
    incluirInactivos: boolean,
  ): Observable<Paginado<ProveedorOpcionDto>> {
    return this.http.get<Paginado<ProveedorOpcionDto>>('proveedores', {
      params: paramsDeConsulta({
        pagina,
        tamanio,
        orden: 'razonSocial',
        q,
        filtros: { incluirInactivos: incluirInactivos ? 'true' : '' },
      }),
    });
  }

  buscarCondicionesPago({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<CondicionPagoDto>> {
    return this.http.get<Paginado<CondicionPagoDto>>('condiciones-de-pago', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'nombre', q }),
    });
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

  private accion(url: string, cuerpo: unknown): Observable<ComprobanteDetalleDto> {
    return this.http.post<Respuesta<ComprobanteDetalleDto>>(url, cuerpo).pipe(map((r) => r.datos));
  }

  private deProveedor<T>(
    url: string,
    { q, pagina, tamanio }: ConsultaReferencia,
    proveedorId: number,
  ): Observable<Paginado<T>> {
    const consulta: PageQuery = {
      pagina,
      tamanio,
      q,
      filtros: { proveedorId: String(proveedorId) },
    };
    return this.http.get<Paginado<T>>(url, { params: paramsDeConsulta(consulta) });
  }
}
