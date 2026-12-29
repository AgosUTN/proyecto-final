import { HttpClient, HttpResourceRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { MedioPago } from '@core/estados/nombres';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import {
  CompraCompletarDto,
  CompraTiendaDto,
  ComprobanteDto,
  DatosFiscalesDto,
  DescuentoVigenteDto,
  FormaReintegro,
  NotaCreditoAltaDto,
  ReceptorDto,
  ResultadoImportacionDto,
  VarianteDto,
  VentaDetalleDto,
  VentaEdicionDto,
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
   * Movimientos de stock que originó una venta, del más reciente al más antiguo: su salida, las devoluciones y, si se
   * canceló, su reversión (RNS-MOV-08). Para `httpResource<Paginado<MovimientoDeVentaDto>>`; exige el permiso de consultar stock.
   */
  /** Pedido de la venta con envío (`Paginado<PedidoDeVentaDto>`), para enlazarlo desde el detalle. */
  pedidoUrl(ventaId: number): HttpResourceRequest {
    return {
      url: 'pedidos',
      params: paramsDeConsulta({ pagina: 1, tamanio: 1, filtros: { ventaId: String(ventaId) } }),
    };
  }

  movimientosUrl(ventaId: number): HttpResourceRequest {
    return {
      url: 'stock/movimientos',
      params: paramsDeConsulta({
        pagina: 1,
        tamanio: TAMANIO_MAXIMO,
        orden: 'fecha',
        direccion: 'desc',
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

  // --- Nota de crédito parcial -----------------------------------------------------------------
  /** Lo que puede acreditarse de una venta, para `httpResource<Respuesta<AcreditacionDto>>`. */
  acreditacionUrl(ventaId: number): string {
    return `comprobantes/nota-credito/venta/${ventaId}`;
  }

  /** Emite una nota de crédito por los productos devueltos o por un importe. */
  emitirNotaParcial(dto: NotaCreditoAltaDto): Observable<ComprobanteDto> {
    return this.http
      .post<Respuesta<ComprobanteDto>>('comprobantes/nota-credito', dto)
      .pipe(map((r) => r.datos));
  }

  /** Solicita de nuevo al procesador el reintegro pendiente de una nota, o registra que se hizo por otra forma. */
  reintegrarNota(
    comprobanteId: number,
    formaReintegro: FormaReintegro,
  ): Observable<ComprobanteDto> {
    return this.http
      .post<Respuesta<ComprobanteDto>>(`comprobantes/${comprobanteId}/reintegrar`, {
        formaReintegro,
      })
      .pipe(map((r) => r.datos));
  }

  // --- Edición de una venta y registro de una compra con problema ------------------------------
  readonly datosFiscalesUrl = 'datos-fiscales';

  /** Medios de pago del catálogo, para `httpResource<Paginado<MedioPagoDto>>`. */
  mediosPagoUrl(): HttpResourceRequest {
    return {
      url: 'medios-de-pago',
      params: paramsDeConsulta({ pagina: 1, tamanio: TAMANIO_MAXIMO, orden: 'id' }),
    };
  }

  /** Canales de venta del catálogo, para `httpResource<Paginado<CanalVentaDto>>`. */
  canalesUrl(): HttpResourceRequest {
    return {
      url: 'canales-de-venta',
      params: paramsDeConsulta({ pagina: 1, tamanio: TAMANIO_MAXIMO, orden: 'id' }),
    };
  }

  /** Stock y precio vigente de las variantes de una venta, para `httpResource<Paginado<VarianteDto>>`. */
  stockDeVariantesUrl(varianteIds: readonly number[]): HttpResourceRequest {
    return {
      url: 'stock',
      params: paramsDeConsulta({
        pagina: 1,
        tamanio: TAMANIO_MAXIMO,
        filtros: { varianteIds: varianteIds.join(',') },
      }),
    };
  }

  /** Crédito del cliente de una venta mayorista, para `httpResource<Respuesta<CuentaCorrienteDto>>`. */
  cuentaCorrienteUrl(clienteId: number): string {
    return `ventas/mayoristas/${clienteId}/cuenta-corriente`;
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

  /** Reemplaza los datos de una venta no facturada. */
  editar(ventaId: number, dto: VentaEdicionDto): Observable<VentaDetalleDto> {
    return this.http
      .put<Respuesta<VentaDetalleDto>>(`ventas/${ventaId}`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Vinculación de la tienda online, para `httpResource<Respuesta<ConexionTiendanubeDto>>`. */
  readonly conexionTiendaUrl = 'tiendanube/conexion';
  /** Sincronización de la tienda, con los conteos de sus ventas, para `httpResource<Respuesta<SincronizacionTiendanubeDto>>`. */
  readonly sincronizacionTiendaUrl = 'tiendanube/sincronizacion';

  /** Compras de la tienda online importadas como ventas, para `httpResource<Paginado<CompraTiendaDto>>`. */
  comprasTiendaUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: 'tiendanube/compras', params: paramsDeConsulta(consulta) };
  }

  /** Importa las ventas de la tienda modificadas desde la última importación. */
  importarVentasTienda(): Observable<ResultadoImportacionDto> {
    return this.http
      .post<Respuesta<ResultadoImportacionDto>>('tiendanube/compras/importar', null)
      .pipe(map((r) => r.datos));
  }

  /** Lee de nuevo la compra en Tiendanube y la procesa. */
  reintentarCompra(id: number): Observable<CompraTiendaDto> {
    return this.http
      .post<Respuesta<CompraTiendaDto>>(`tiendanube/compras/${id}/reintentar`, null)
      .pipe(map((r) => r.datos));
  }

  /** Marca lista para retirar la compra que se retira en el local; Tiendanube avisa al comprador. */
  listaParaRetirar(compraId: number): Observable<CompraTiendaDto> {
    return this.http
      .post<Respuesta<CompraTiendaDto>>(`tiendanube/compras/${compraId}/lista-para-retirar`, null)
      .pipe(map((r) => r.datos));
  }

  /** Registra el retiro en el local de la compra: su venta pasa a Entregada. */
  registrarRetiro(compraId: number): Observable<CompraTiendaDto> {
    return this.http
      .post<Respuesta<CompraTiendaDto>>(`tiendanube/compras/${compraId}/retiro`, null)
      .pipe(map((r) => r.datos));
  }

  /** Informa a Tiendanube en el momento los avisos pendientes de la compra («Reintentar ahora»). */
  informarEnvio(compraId: number): Observable<CompraTiendaDto> {
    return this.http
      .post<Respuesta<CompraTiendaDto>>(`tiendanube/compras/${compraId}/informar-envio`, null)
      .pipe(map((r) => r.datos));
  }

  /** Descarta la compra y cancela su venta pendiente. */
  descartarCompra(id: number): Observable<CompraTiendaDto> {
    return this.http
      .post<Respuesta<CompraTiendaDto>>(`tiendanube/compras/${id}/descartar`, null)
      .pipe(map((r) => r.datos));
  }

  /** Compra de la tienda con un problema, para `httpResource<Respuesta<CompraParaCompletarDto>>`. */
  compraParaCompletarUrl(compraId: number): string {
    return `tiendanube/compras/${compraId}/para-completar`;
  }

  /** Registra como venta una compra de la tienda con un problema. */
  completarCompra(compraId: number, dto: CompraCompletarDto): Observable<CompraTiendaDto> {
    return this.http
      .post<Respuesta<CompraTiendaDto>>(`tiendanube/compras/${compraId}/completar`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Dirección del PDF de un comprobante, para abrirlo en otra pestaña. */
  urlDeComprobante(comprobanteId: number): string {
    return `/api/comprobantes/${comprobanteId}/archivo`;
  }
}
