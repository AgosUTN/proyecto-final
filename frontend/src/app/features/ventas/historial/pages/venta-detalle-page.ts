import { NgTemplateOutlet } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, catchError, filter, map, of, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import {
  ESTADO_COMPRA_TIENDA,
  ESTADO_FACTURACION,
  ESTADO_PEDIDO,
  ESTADO_VENTA,
  Estado,
  estadoDeAutorizacion,
} from '@core/estados/estados';
import {
  MedioPago,
  NOMBRE_CANAL,
  NOMBRE_CONDICION_IVA,
  NOMBRE_MEDIO,
  NOMBRE_MOTIVO_NOTA,
  NOMBRE_TIPO_DOCUMENTO,
  NOMBRE_TIPO_MOVIMIENTO,
} from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { cantidadConSigno } from '@core/formatters/cantidad';
import { CuitPipe } from '@core/formatters/cuit.pipe';
import { domicilioDe, localidadDe } from '@core/formatters/direccion';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { ESTADO_ENTREGA_TIENDA, avisoPendiente, estadoEnTienda } from '@core/ventas/envio-tienda';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import {
  AccionMenu,
  Alerta,
  Boton,
  Cabecera,
  CeldaGrupo,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  InputCampo,
  MenuAcciones,
  OpcionSegmentado,
  Panel,
  RenglonTotal,
  SeccionDePagina,
  SeccionPagina,
  SeccionesPagina,
  Segmentado,
  Sello,
  Skeleton,
  Tabla,
  ToastService,
  Totales,
} from '@shared/ui';
import { abrirEmitirFactura } from '../components/emitir-factura';
import { TEXTO_NO_EDITABLE } from '../data-access/edicion';
import {
  CompraTiendaDto,
  ComprobanteDeVentaDto,
  ComprobanteDto,
  CuotaDto,
  FormaReintegro,
  LineaVentaDto,
  MovimientoDeVentaDto,
  PedidoDeVentaDto,
  VentaDetalleDto,
} from '../data-access/models/ventas.dto';
import { VentasApi } from '../data-access/ventas.api';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/** Estados de una línea que se informan en el detalle; la línea vigente no lleva sello. */
const ESTADO_LINEA: Record<Exclude<LineaVentaDto['estado'], 'VIGENTE'>, Estado> = {
  CANCELADA: { texto: 'Cancelada', tono: 'neutro' },
  DEVOLUCION_PARCIAL: { texto: 'Devolución parcial', tono: 'adv' },
  DEVOLUCION_TOTAL: { texto: 'Devolución total', tono: 'neutro' },
};

type EdicionVenta = VentaDetalleDto['ediciones'][number];
/** Dato que modificó una edición, con la edición a la que pertenece. */
type CambioDeEdicion = EdicionVenta['cambios'][number] & { clave: string; edicion: EdicionVenta };

const MEDIOS = Object.keys(NOMBRE_MEDIO) as MedioPago[];

/** Estados de una venta que admite notas de crédito parciales. */
const ESTADOS_CON_NOTA: VentaDetalleDto['estado'][] = [
  'COMPLETADA',
  'ENTREGADA',
  'DEVOLUCION_PARCIAL',
  'DEVOLUCION_TOTAL',
];

/**
 * Detalle de una venta (patrón Detalle, mockup 04): líneas y totales en la columna principal; comprador, comprobantes
 * y pago en la columna lateral. Debajo de las líneas, el historial: los movimientos que originó la venta, para quien
 * consulta el stock, y los cambios de cada edición. Desde esta pantalla se confirma o se repite el cobro de una venta
 * pendiente, se emite su factura (con los datos del comprador, que se completan en un drawer), se edita y se cancela,
 * según los permisos de la sesión. En teléfono, los paneles se reparten en pestañas.
 */
@Component({
  selector: 'app-venta-detalle-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    MenuAcciones,
    Cabecera,
    Panel,
    Tabla,
    CeldaTabla,
    CeldaGrupo,
    Segmentado,
    SeccionesPagina,
    SeccionDePagina,
    Totales,
    Sello,
    Alerta,
    Boton,
    InputCampo,
    EstadoVacio,
    Skeleton,
    ArsPipe,
    CuitPipe,
    FechaPipe,
    PorcentajePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './venta-detalle-page.html',
  styleUrl: './venta-detalle-page.scss',
})
export default class VentaDetallePage {
  private readonly api = inject(VentasApi);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Identificador de la venta, tomado de la ruta. */
  readonly id = input.required<string>();

  protected readonly detalle = httpResource<Respuesta<VentaDetalleDto>>(() =>
    this.api.obtenerUrl(Number(this.id())),
  );
  protected readonly venta = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  /** Venta que ingresó desde la tienda online: su cobro y su cancelación se gestionan en Tiendanube. */
  protected readonly deLaTienda = computed(() => this.venta()?.canal === 'ECOMMERCE_PROPIO');
  protected readonly compraTienda = httpResource<Respuesta<CompraTiendaDto | null>>(() => {
    const venta = this.venta();
    return venta?.canal === 'ECOMMERCE_PROPIO' ? this.api.compraTiendaUrl(venta.id) : undefined;
  });
  protected readonly compra = computed(() =>
    this.compraTienda.hasValue() ? this.compraTienda.value().datos : null,
  );
  protected readonly estadoCompra = computed(() => {
    const compra = this.compra();
    return compra ? ESTADO_COMPRA_TIENDA[compra.estado] : null;
  });
  /** Seguimiento de la entrega de la compra pagada de la tienda, con lo informado a Tiendanube. */
  protected readonly seguimiento = computed(() => this.compra()?.seguimiento ?? null);
  /**
   * Retiro en el local de la compra de la tienda (mockups 235 y 236; decisiones de implementación,
   * `ENVIO_TIENDANUBE`): `null` si la compra se envía o todavía no se pagó.
   */
  protected readonly retiro = computed(() => {
    const compra = this.compra();
    return compra?.entrega === 'RETIRO' ? compra.seguimiento : null;
  });
  protected readonly estadoRetiro = computed(() => {
    const retiro = this.retiro();
    return retiro ? ESTADO_ENTREGA_TIENDA[retiro.entrega] : null;
  });
  private readonly gestionaRetiro = computed(
    () => this.auth.puede('pedidos:gestionar') || this.auth.puede('ventas:registrar'),
  );
  protected readonly puedeMarcarLista = computed(
    () =>
      this.gestionaRetiro() &&
      this.venta()?.estado === 'COMPLETADA' &&
      this.retiro()?.entrega === 'POR_PREPARAR',
  );
  protected readonly puedeRegistrarRetiro = computed(
    () =>
      this.gestionaRetiro() &&
      this.venta()?.estado === 'COMPLETADA' &&
      this.retiro()?.entrega === 'LISTA_PARA_RETIRAR',
  );
  /** Con una acción del retiro, esa es la principal y la emisión de la factura pasa a secundaria. */
  protected readonly accionRetiro = computed(
    () => this.puedeMarcarLista() || this.puedeRegistrarRetiro(),
  );
  protected readonly estadoEnTienda = estadoEnTienda;
  protected readonly avisoPendiente = avisoPendiente;
  protected readonly informando = signal(false);
  protected readonly inexistente = computed(
    () => codigoDe(this.detalle.error()) === 'NO_ENCONTRADO',
  );

  constructor() {
    nombrarMiga(() => {
      const venta = this.venta();
      return venta ? `Venta ${venta.numero}` : null;
    });
  }

  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  protected readonly estado = computed(() => {
    const venta = this.venta();
    return venta ? ESTADO_VENTA[venta.estado] : null;
  });
  protected readonly facturacion = computed(() => {
    const venta = this.venta();
    return venta ? ESTADO_FACTURACION[venta.estadoFacturacion] : null;
  });

  /** Por qué no se ofrece «Editar venta» a quien tiene el permiso. */
  private readonly motivoNoEditable = computed(() => {
    const motivo = this.venta()?.edicion.motivo;
    return motivo && this.auth.puede('ventas:editar') ? ` ${TEXTO_NO_EDITABLE[motivo]}` : '';
  });

  protected readonly bajada = computed(() => {
    const venta = this.venta();
    if (!venta) return null;
    const formato = new FechaPipe();
    const fecha = formato.transform(venta.fecha, 'hora');
    const ultima = venta.ediciones[0];
    const edicion = ultima
      ? ` Editada el ${formato.transform(ultima.fecha, 'hora')} por ${ultima.usuario}.`
      : '';
    if (venta.canal === 'ECOMMERCE_PROPIO') {
      const compra = this.compra();
      const origen = compra ? ` con la compra n.º ${compra.numero} de Tiendanube` : '';
      const retiro = this.retiro();
      const resto = `${edicion}${this.motivoNoEditable()}`;
      if (retiro?.fechaRetiro) {
        return `Retirada en el local el ${formato.transform(retiro.fechaRetiro, 'hora')}. Ingresó desde la tienda online${origen}; la cancelación se realiza desde Tiendanube.${resto}`;
      }
      if (retiro?.fechaListaParaRetirar) {
        return `Lista para retirar en el local desde el ${formato.transform(retiro.fechaListaParaRetirar, 'hora')}. Ingresó desde la tienda online${origen}; la cancelación se realiza desde Tiendanube.${resto}`;
      }
      const paraRetirar = retiro ? ', para retirar en el local' : '';
      return `Ingresó desde la tienda online el ${fecha}${origen ? `,${origen}` : ''}${paraRetirar}. La cancelación se realiza desde Tiendanube.${resto}`;
    }
    const vendedor = venta.vendedor ? ` por ${venta.vendedor}` : '';
    return `Registrada en ${NOMBRE_CANAL[venta.canal]} el ${fecha}${vendedor}.${edicion}${this.motivoNoEditable()}`;
  });

  // --- Líneas y totales ------------------------------------------------------------------------
  protected readonly columnas: ColumnaTabla<LineaVentaDto>[] = [
    { clave: 'producto', encabezado: 'Producto', principal: true },
    { clave: 'cantidad', encabezado: 'Cantidad', alinear: 'fin', valor: (l) => l.cantidad },
    { clave: 'precio', encabezado: 'Precio unitario', alinear: 'fin' },
    { clave: 'descuento', encabezado: 'Descuento', alinear: 'fin', secundaria: true },
    { clave: 'subtotal', encabezado: 'Subtotal', alinear: 'fin' },
  ];
  protected readonly claveLinea = (l: LineaVentaDto) => l.id;
  protected readonly lineas = computed(() => this.venta()?.lineas ?? []);

  protected readonly resumenLineas = computed(() => {
    const venta = this.venta();
    if (!venta) return null;
    const productos = venta.lineas.length === 1 ? '1 producto' : `${venta.lineas.length} productos`;
    const unidades = venta.unidades === 1 ? '1 unidad' : `${venta.unidades} unidades`;
    return `${productos}, ${unidades}`;
  });

  protected atributosDe(linea: LineaVentaDto): string {
    return [linea.color, linea.material, linea.tamanio].filter(Boolean).join(' · ');
  }

  protected estadoDeLinea(linea: LineaVentaDto): Estado | null {
    if (linea.cantidadDevuelta > 0 && linea.cantidadDevuelta < linea.cantidad) {
      return {
        texto: `${linea.cantidadDevuelta} de ${linea.cantidad} ${linea.cantidadDevuelta === 1 ? 'devuelta' : 'devueltas'}`,
        tono: 'adv',
      };
    }
    return linea.estado === 'VIGENTE' ? null : ESTADO_LINEA[linea.estado];
  }

  // --- Notas de crédito y arrepentimiento ------------------------------------------------------
  /** Comprobantes de la venta, del último al primero: las notas quedan sobre el comprobante que modifican. */
  protected readonly comprobantes = computed(() =>
    [...(this.venta()?.comprobantes ?? [])].reverse(),
  );

  /** Comprobante que una nota parcial modifica y por qué motivo. */
  protected detalleDeNota(comprobante: ComprobanteDeVentaDto): string | null {
    const nota = comprobante.notaCredito;
    if (!nota) return null;
    const original = this.venta()?.comprobantes.find(
      (c) => c.id === comprobante.comprobanteOriginalId,
    );
    const motivo = nota.motivo === 'OTRO' ? nota.detalle : `${NOMBRE_MOTIVO_NOTA[nota.motivo]}.`;
    return [original ? `Sobre ${original.denominacion}.` : null, motivo].filter(Boolean).join(' ');
  }

  /** Se acredita la factura autorizada o, en una venta que no se factura, su ticket. */
  protected admiteNota(comprobante: ComprobanteDeVentaDto): boolean {
    const venta = this.venta();
    if (!venta || !this.auth.puede('ventas:cancelar') || !comprobante.saldo) return false;
    if (!ESTADOS_CON_NOTA.includes(venta.estado)) return false;
    return comprobante.tipo === 'FACTURA'
      ? comprobante.tipoAutorizacion !== 'SIN_AUTORIZACION'
      : comprobante.tipo === 'TICKET' && venta.estadoFacturacion === 'SIN_FACTURAR';
  }

  protected readonly reintegros = computed(() =>
    (this.venta()?.comprobantes ?? []).flatMap(({ id, notaCredito: nota }) =>
      nota?.fechaReintegro && nota.importeReintegro > 0
        ? [{ id, fecha: nota.fechaReintegro, importe: nota.importeReintegro }]
        : [],
    ),
  );

  protected accionesDeReintegro(comprobante: ComprobanteDeVentaDto): AccionMenu[] {
    const accion = (etiqueta: string, forma: FormaReintegro): AccionMenu => ({
      etiqueta,
      alHacer: () => this.reintegrar(comprobante, forma),
    });
    return [
      accion('Reintentar el reintegro a la tarjeta', 'REINTEGRO_PROCESADOR'),
      accion('Registrar la entrega en efectivo', 'DINERO_EFECTIVO'),
      accion('Registrar la transferencia', 'TRANSFERENCIA_BANCARIA'),
    ];
  }

  /** Resuelve el reintegro de una nota que el procesador de pagos no pudo realizar. */
  private reintegrar(comprobante: ComprobanteDeVentaDto, forma: FormaReintegro): void {
    if (this.enCurso()) return;
    this.enCurso.set(true);
    this.errorAccion.set(null);
    this.api
      .reintegrarNota(comprobante.id, forma)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.enCurso.set(false);
          this.toast.exito('Reintegro registrado.');
          this.detalle.reload();
        },
        error: (error: unknown) => this.alFallar(error),
      });
  }

  /** Plazo en el que el comprador de una venta a distancia puede arrepentirse (Ley 24.240, artículo 34). */
  protected readonly plazoArrepentimiento = computed(() => {
    const venta = this.venta();
    const plazo = venta?.arrepentimiento;
    if (!plazo || venta.estado === 'CANCELADA') return null;
    if (!plazo.hasta) return `${plazo.dias} días desde la entrega`;
    return `${plazo.vigente ? 'Hasta el' : 'Venció el'} ${new FechaPipe().transform(plazo.hasta)}`;
  });

  protected readonly renglones = computed<RenglonTotal[]>(() => {
    const venta = this.venta();
    if (!venta) return [];
    const renglones: RenglonTotal[] = [
      { etiqueta: 'Subtotal', valor: formatearArs(venta.totalBruto) },
    ];
    if (venta.totalDescuentos > 0) {
      renglones.push({ etiqueta: 'Descuentos', valor: formatearArs(-venta.totalDescuentos) });
    }
    if (!venta.preciosIncluyenIva) {
      renglones.push({ etiqueta: 'IVA', valor: formatearArs(venta.totalImpuestos) });
    }
    if (venta.totalEnvio > 0) {
      renglones.push({ etiqueta: 'Envío', valor: formatearArs(venta.totalEnvio) });
    }
    return renglones;
  });
  protected readonly notaTotales = computed(() => {
    const venta = this.venta();
    if (!venta?.preciosIncluyenIva) return null;
    return `Precios con IVA incluido. IVA contenido: ${formatearArs(venta.totalImpuestos)}`;
  });

  // --- Pedido ---------------------------------------------------------------------------------
  /** El pedido de la venta con envío, para quien gestiona los pedidos (RNS-ENV-01). */
  protected readonly pedido = httpResource<Paginado<PedidoDeVentaDto>>(() => {
    // Se vuelve a consultar con cada recarga de la venta: el pedido se crea al completarse
    const venta = this.venta();
    return venta?.entrega && this.auth.puede('pedidos:gestionar')
      ? this.api.pedidoUrl(venta.id)
      : undefined;
  });
  protected readonly pedidoDeVenta = computed(() =>
    this.pedido.hasValue() ? (this.pedido.value().datos[0] ?? null) : null,
  );
  protected readonly estadoPedido = (p: PedidoDeVentaDto) => ESTADO_PEDIDO[p.estado];

  // --- Movimientos de stock --------------------------------------------------------------------
  /** Los movimientos que originó la venta se muestran a quien consulta el stock (RNS-MOV-08). */
  protected readonly veMovimientos = computed(() => this.auth.puede('stock:leer'));
  private readonly estadoVenta = computed(() => this.venta()?.estado ?? null);

  protected readonly movimientos = httpResource<Paginado<MovimientoDeVentaDto>>(() => {
    // Se vuelven a consultar cuando la venta cambia de estado: al cobrarse descuenta stock y al cancelarse lo repone
    const estado = this.estadoVenta();
    return this.veMovimientos() && estado ? this.api.movimientosUrl(Number(this.id())) : undefined;
  });
  protected readonly filasMovimientos = computed(() =>
    this.movimientos.hasValue() ? this.movimientos.value().datos : [],
  );
  protected readonly errorMovimientos = computed(() =>
    this.movimientos.error() ? textoDeError(codigoDe(this.movimientos.error())) : null,
  );
  protected readonly resumenMovimientos = computed(() => {
    if (!this.movimientos.hasValue()) return null;
    const total = this.movimientos.value().total;
    if (total === 0) return null;
    return total === 1 ? '1 movimiento' : `${total.toLocaleString('es-AR')} movimientos`;
  });

  protected readonly columnasMovimientos: ColumnaTabla<MovimientoDeVentaDto>[] = [
    { clave: 'fecha', encabezado: 'Fecha' },
    { clave: 'variante', encabezado: 'Producto', principal: true },
    { clave: 'tipo', encabezado: 'Movimiento', valor: (m) => NOMBRE_TIPO_MOVIMIENTO[m.tipo] },
    { clave: 'cantidad', encabezado: 'Cantidad', alinear: 'fin' },
    {
      clave: 'usuario',
      encabezado: 'Usuario',
      secundaria: true,
      valor: (m) => m.usuario ?? 'Automático',
    },
  ];
  protected readonly claveMovimiento = (m: MovimientoDeVentaDto) => m.id;
  protected readonly cantidadConSigno = cantidadConSigno;

  // --- Historial de cambios --------------------------------------------------------------------
  protected readonly opcionesHistorial: OpcionSegmentado[] = [
    { valor: 'stock', etiqueta: 'Movimientos de stock' },
    { valor: 'cambios', etiqueta: 'Historial de cambios' },
  ];
  private readonly historialElegido = signal<'stock' | 'cambios' | null>(null);
  /** Una venta editada abre en sus cambios; sin permiso para consultar el stock, es lo único que se muestra. */
  protected readonly vistaHistorial = computed(() => {
    const editada = (this.venta()?.ediciones.length ?? 0) > 0;
    if (!editada) return 'stock';
    return this.veMovimientos() ? (this.historialElegido() ?? 'cambios') : 'cambios';
  });

  /** Un producto o una cuota que se agregó o se quitó no tiene un valor del otro lado; los demás datos, sin informar. */
  protected sinValor(cambio: CambioDeEdicion): string {
    return /^(Producto|Cuota) /.test(cambio.dato) ? '—' : 'No informado';
  }

  protected elegirHistorial(vista: string): void {
    this.historialElegido.set(vista as 'stock' | 'cambios');
  }

  protected readonly cambios = computed<CambioDeEdicion[]>(() =>
    (this.venta()?.ediciones ?? []).flatMap((edicion) =>
      edicion.cambios.map((cambio, i) => ({ ...cambio, clave: `${edicion.id}-${i}`, edicion })),
    ),
  );
  protected readonly columnasCambios: ColumnaTabla<CambioDeEdicion>[] = [
    { clave: 'dato', encabezado: 'Dato', principal: true },
    { clave: 'anterior', encabezado: 'Antes' },
    { clave: 'nuevo', encabezado: 'Después' },
  ];
  protected readonly claveCambio = (c: CambioDeEdicion) => c.clave;
  protected readonly edicionDe = (c: CambioDeEdicion) => c.edicion.id;
  protected readonly resumenCambios = computed(() => {
    const ediciones = this.venta()?.ediciones.length ?? 0;
    return ediciones === 1 ? '1 edición' : `${ediciones} ediciones`;
  });

  /** Grupos de paneles que en teléfono se muestran como pestañas. */
  protected readonly secciones = computed<SeccionPagina[]>(() => [
    { id: 'productos', etiqueta: 'Productos', cuenta: this.lineas().length },
    { id: 'comprador', etiqueta: this.venta()?.entrega ? 'Comprador y entrega' : 'Comprador' },
    { id: 'pago', etiqueta: 'Pago' },
    ...(this.veMovimientos() || this.cambios().length > 0
      ? [{ id: 'historial', etiqueta: 'Historial' }]
      : []),
  ]);

  // --- Comprador -------------------------------------------------------------------------------
  protected readonly condiciones = NOMBRE_CONDICION_IVA;
  protected readonly documentos = NOMBRE_TIPO_DOCUMENTO;
  protected readonly medios = NOMBRE_MEDIO;
  protected readonly domicilioDe = domicilioDe;
  protected readonly localidadDe = localidadDe;

  /** La venta se registró sin datos del comprador: consumidor final sin identificar. */
  protected readonly sinComprador = computed(() => {
    const venta = this.venta();
    if (!venta) return false;
    const r = venta.receptor;
    return !venta.cliente && !r.cuit && !r.numeroDocumento && !r.razonSocial && !r.condicionIva;
  });

  protected readonly veFichaMayorista = computed(() => this.auth.puede('mayoristas:administrar'));

  // --- Comprobantes ----------------------------------------------------------------------------
  protected readonly autorizacionDe = (c: ComprobanteDeVentaDto) =>
    estadoDeAutorizacion(c.tipoAutorizacion, c.motivoRechazoAutorizacion);

  protected urlDe(comprobante: ComprobanteDeVentaDto): string {
    return this.api.urlDeComprobante(comprobante.id);
  }

  // --- Pago ------------------------------------------------------------------------------------
  /** Lo que resta cobrar (positivo) o devolver (negativo) después de editar una venta cobrada. */
  protected readonly diferencia = computed(() => this.venta()?.diferenciaDeCobro ?? 0);
  /** La compra cambió en Tiendanube después de editar la venta: no se actualiza sola. */
  protected readonly cambioEnTienda = computed(() => this.compra()?.fechaCambioEnTienda ?? null);

  protected readonly estadoPago = computed<Estado | null>(() => {
    const venta = this.venta();
    if (!venta) return null;
    if (venta.estado === 'CANCELADA') return { texto: 'Sin efecto', tono: 'neutro' };
    if (venta.cobroEnProceso) return { texto: 'En proceso', tono: 'info' };
    if (venta.estado === 'PENDIENTE') return { texto: 'Rechazado', tono: 'error' };
    const cuotas = venta.cuotas;
    if (cuotas.length > 0 && cuotas.every((c) => c.fechaPago !== null)) {
      return { texto: 'Cobrado', tono: 'exito' };
    }
    if (cuotas.some((c) => c.vencida)) return { texto: 'Con cuotas vencidas', tono: 'error' };
    return { texto: 'Pendiente', tono: 'adv' };
  });

  protected estadoDeCuota(cuota: CuotaDto): Estado {
    if (cuota.fechaPago !== null) return { texto: 'Pagada', tono: 'exito' };
    return cuota.vencida
      ? { texto: 'Vencida', tono: 'error' }
      : { texto: 'Pendiente', tono: 'adv' };
  }

  // --- Acciones --------------------------------------------------------------------------------
  protected readonly enCurso = signal(false);
  protected readonly errorAccion = signal<string | null>(null);
  /** El rechazo se conoció en esta pantalla, al confirmar el cobro: el aviso se anuncia como alerta. */
  protected readonly rechazado = signal(false);
  /**
   * Venta pendiente sin cobro en proceso: el procesador de pagos rechazó su último cobro (CUU1.2, camino 2.a). Se
   * informa también al volver a abrir la venta, no solo en el momento del rechazo.
   */
  protected readonly cobroRechazado = computed(() => {
    const venta = this.venta();
    return (
      venta?.estado === 'PENDIENTE' && !venta.cobroEnProceso && venta.canal !== 'ECOMMERCE_PROPIO'
    );
  });

  private readonly registra = computed(() => this.auth.puede('ventas:registrar'));
  /** El cobro y la cancelación de una venta de la tienda online se gestionan en Tiendanube. */
  private readonly gestionaElSistema = computed(() => !!this.venta() && !this.deLaTienda());

  /** El cobro pasó al procesador de pagos y todavía no se conoce su resultado. */
  protected readonly puedeConfirmar = computed(
    () => this.registra() && this.gestionaElSistema() && this.venta()?.cobroEnProceso === true,
  );
  /** Con el cobro rechazado, quien registra ventas la cobra con otro medio de pago. */
  protected readonly puedeCobrar = computed(() => this.registra() && this.cobroRechazado());
  /** Quien registra ventas solicita de nuevo la autorización de un comprobante pendiente. */
  protected readonly puedeAutorizar = this.registra;
  /** Quien cancela ventas anula una factura o una nota que ARCA no autorizó. */
  protected readonly puedeAnular = computed(() => this.auth.puede('ventas:cancelar'));
  /**
   * Venta cancelada con su comprobante original y sin nota de crédito, porque se anuló: quien cancela ventas la emite
   * de nuevo por el saldo.
   */
  protected readonly puedeEmitirNota = computed(() => {
    const venta = this.venta();
    if (!venta || venta.estado !== 'CANCELADA' || !this.puedeAnular()) return false;
    const tipos = venta.comprobantes.map((c) => c.tipo);
    return (
      (tipos.includes('FACTURA') || tipos.includes('TICKET')) && !tipos.includes('NOTA_CREDITO')
    );
  });
  /** Motivo del último rechazo de ARCA al emitir la factura, mientras la venta siga sin factura. */
  protected readonly rechazoFactura = computed(() => {
    const venta = this.venta();
    return venta && venta.estadoFacturacion !== 'FACTURADA' ? venta.motivoRechazoFactura : null;
  });
  protected readonly puedeFacturar = computed(() => {
    const venta = this.venta();
    return (
      this.registra() &&
      !!venta &&
      (venta.estado === 'COMPLETADA' || venta.estado === 'ENTREGADA') &&
      venta.estadoFacturacion !== 'FACTURADA'
    );
  });
  /** Solo se edita la venta que lo admite (RNS-VENTA-07); la mayorista exige además administrar sus clientes. */
  protected readonly puedeEditar = computed(() => {
    const venta = this.venta();
    return (
      !!venta?.edicion.editable &&
      this.auth.puede('ventas:editar') &&
      (venta.clienteMayoristaId === null || this.auth.puede('mayoristas:administrar'))
    );
  });
  /** La venta sin cobrar la cancela quien la registra; la cobrada exige el permiso de cancelación (RNS-VENTA-16). */
  protected readonly puedeCancelar = computed(() => {
    const venta = this.venta();
    if (!venta || venta.cobroEnProceso || !this.gestionaElSistema()) return false;
    if (venta.estado === 'PENDIENTE') return this.registra() || this.auth.puede('ventas:cancelar');
    return (
      (venta.estado === 'COMPLETADA' || venta.estado === 'ENTREGADA') &&
      this.auth.puede('ventas:cancelar')
    );
  });

  /** RNS-DEV-11: la venta entregada o con una devolución parcial admite una solicitud de devolución. */
  protected readonly puedeSolicitarDevolucion = computed(() => {
    const venta = this.venta();
    return (
      !!venta &&
      (venta.estado === 'ENTREGADA' || venta.estado === 'DEVOLUCION_PARCIAL') &&
      this.auth.puede('devoluciones:registrar')
    );
  });
  /** La venta con devoluciones procesadas enlaza a ellas, para quien consulta las devoluciones. */
  protected readonly veDevoluciones = computed(() => {
    const venta = this.venta();
    return (
      !!venta &&
      (venta.estado === 'DEVOLUCION_PARCIAL' || venta.estado === 'DEVOLUCION_TOTAL') &&
      (this.auth.puede('devoluciones:registrar') ||
        this.auth.puede('devoluciones:verificar') ||
        this.auth.puede('devoluciones:evaluar'))
    );
  });

  protected readonly opcionesMedio = MEDIOS.map((medio) => [medio, NOMBRE_MEDIO[medio]] as const);
  protected readonly otroMedio = signal<MedioPago>('EFECTIVO');

  protected elegirMedio(evento: Event): void {
    this.otroMedio.set((evento.target as HTMLSelectElement).value as MedioPago);
  }

  /** Consulta el resultado del cobro en proceso (CUU1.2). */
  protected confirmarCobro(): void {
    const venta = this.venta();
    if (!venta || this.enCurso()) return;
    this.ejecutar(this.api.confirmarCobro(venta.id), (actual) => {
      if (actual.estado !== 'PENDIENTE') this.toast.exito('Cobro confirmado.');
    });
  }

  /** Cobra la venta pendiente con otro medio de pago (CUU1.2, camino 2.a). */
  protected cobrarConOtroMedio(): void {
    const venta = this.venta();
    if (!venta || this.enCurso()) return;
    this.ejecutar(this.api.cambiarMedioPago(venta.id, this.otroMedio()), (actual) => {
      if (actual.estado !== 'PENDIENTE') this.toast.exito('Venta cobrada.');
    });
  }

  /**
   * Emite la factura a pedido del cliente. La venta mayorista se factura con los datos de su cliente; en las demás, el
   * drawer muestra los datos del comprador registrados y permite completarlos (RNS-CMP-05).
   */
  protected emitirFactura(): void {
    const venta = this.venta();
    if (!venta || this.enCurso()) return;
    this.errorAccion.set(null);
    if (venta.clienteMayoristaId === null) {
      this.enCurso.set(true);
      this.api
        .datosFiscales()
        .pipe(
          map((fiscales) => fiscales.montoIdentificacionConsumidorFinal),
          // Sin el importe de identificación, ese control lo hace solo la API al emitir la factura
          catchError(() => of(null)),
          switchMap((montoIdentificacion) => {
            this.enCurso.set(false);
            return abrirEmitirFactura(this.dialogo, {
              numero: venta.numero,
              total: venta.totalNeto,
              receptor: venta.receptor,
              montoIdentificacion,
              facturar: (receptor) => this.api.facturar(venta.id, receptor),
            });
          }),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((factura) => this.alFacturar(factura));
      return;
    }
    this.dialogo
      .confirmar({
        titulo: `Emitir la factura de la venta ${venta.numero}`,
        mensaje: `La factura se emite a nombre de ${venta.receptor.razonSocial ?? venta.cliente} por ${formatearArs(venta.totalNeto)}. Un comprobante emitido solo se anula con una nota de crédito.`,
        accion: 'Emitir factura',
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.enCurso.set(true);
          return this.api.facturar(venta.id);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (factura) => this.alFacturar(factura),
        error: (error: unknown) => this.alFallar(error),
      });
  }

  /** La factura que ARCA no llegó a responder se emite igual y queda pendiente de autorización. */
  private alFacturar(factura: ComprobanteDto | undefined): void {
    this.enCurso.set(false);
    if (factura?.tipoAutorizacion === 'SIN_AUTORIZACION') {
      this.toast.info('Factura emitida. Queda pendiente de autorización de ARCA.');
    } else {
      this.toast.exito('Factura emitida.');
    }
    this.detalle.reload();
  }

  /**
   * Solicita de nuevo a ARCA la autorización de un comprobante pendiente. La venta se consulta otra vez también ante
   * un error: la API pudo autorizar un comprobante anterior o registrar el motivo de un rechazo.
   */
  protected reintentarAutorizacion(comprobante: ComprobanteDeVentaDto): void {
    if (this.enCurso()) return;
    this.enCurso.set(true);
    this.errorAccion.set(null);
    this.api
      .autorizarComprobante(comprobante.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.enCurso.set(false);
          this.toast.exito('Comprobante autorizado.');
          this.detalle.reload();
        },
        error: (error: unknown) => {
          this.alFallar(error);
          this.detalle.reload();
        },
      });
  }

  /**
   * Anula un comprobante pendiente, con confirmación. La venta se consulta otra vez también ante un error: si ARCA lo
   * había autorizado, la API registró su CAE.
   */
  protected anular(comprobante: ComprobanteDeVentaDto): void {
    if (this.enCurso()) return;
    this.errorAccion.set(null);
    const factura = comprobante.tipo === 'FACTURA';
    this.dialogo
      .confirmar({
        titulo: 'Anular comprobante',
        mensaje:
          `Se anulará ${comprobante.denominacion}, que ARCA no autorizó. Los comprobantes pendientes posteriores de la ` +
          'misma numeración tomarán el número anterior. ' +
          (factura
            ? 'La venta quedará pendiente de facturación.'
            : 'La nota de crédito podrá emitirse de nuevo.'),
        accion: 'Anular comprobante',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.enCurso.set(true);
          return this.api.anularComprobante(comprobante.id);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.enCurso.set(false);
          this.toast.exito('Comprobante anulado.');
          this.detalle.reload();
        },
        error: (error: unknown) => {
          this.alFallar(error);
          this.detalle.reload();
        },
      });
  }

  /** Emite de nuevo la nota de crédito de la venta cancelada, por el saldo de su comprobante original. */
  protected emitirNota(): void {
    const venta = this.venta();
    if (!venta || this.enCurso()) return;
    this.dialogo
      .confirmar({
        titulo: `Emitir la nota de crédito de la venta ${venta.numero}`,
        mensaje:
          'La nota de crédito se emite por el saldo del comprobante original de la venta cancelada y se presenta ' +
          'ante ARCA en el acto.',
        accion: 'Emitir nota de crédito',
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.enCurso.set(true);
          this.errorAccion.set(null);
          return this.api.emitirNotaDeCancelacion(venta.id);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (nota) => {
          this.enCurso.set(false);
          if (nota.tipoAutorizacion === 'SIN_AUTORIZACION') {
            this.toast.info('Nota de crédito emitida. Queda pendiente de autorización de ARCA.');
          } else {
            this.toast.exito('Nota de crédito emitida.');
          }
          this.detalle.reload();
        },
        error: (error: unknown) => {
          this.alFallar(error);
          this.detalle.reload();
        },
      });
  }

  protected cancelar(): void {
    const venta = this.venta();
    if (!venta || this.enCurso()) return;
    const cobrada = venta.estado !== 'PENDIENTE';
    this.dialogo
      .confirmar({
        titulo: `Cancelar la venta ${venta.numero}`,
        mensaje: cobrada
          ? 'La cancelación repone el stock de sus productos, emite la nota de crédito de su comprobante y reintegra el cobro realizado con el procesador de pagos. La acción es irreversible.'
          : 'La venta queda cancelada sin descontar stock. La acción es irreversible.',
        accion: 'Cancelar venta',
        cancelar: 'Volver',
        peligro: true,
      })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.ejecutar(this.api.cancelar(venta.id), () => this.toast.exito('Venta cancelada.')),
      );
  }

  /** Marca la compra lista para retirar en el local: Tiendanube avisa al comprador. */
  protected marcarListaParaRetirar(): void {
    const compra = this.compra();
    if (!compra || this.enCurso()) return;
    this.dialogo
      .confirmar({
        titulo: `Marcar lista para retirar la compra n.º ${compra.numero}`,
        mensaje:
          'La mercadería queda separada para el comprador. Tiendanube marca la compra lista para retirar y avisa al comprador.',
        accion: 'Marcar lista para retirar',
      })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.ejecutarRetiro(this.api.listaParaRetirar(compra.id), 'Compra lista para retirar.'),
      );
  }

  /** Registra el retiro en el local: la venta pasa a Entregada y Tiendanube marca la compra como entregada. */
  protected registrarRetiro(): void {
    const compra = this.compra();
    if (!compra || this.enCurso()) return;
    this.dialogo
      .confirmar({
        titulo: `Registrar el retiro de la compra n.º ${compra.numero}`,
        mensaje: `La compra queda retirada por ${compra.comprador} y la venta pasa a Entregada. Una venta entregada solo se revierte con una devolución.`,
        accion: 'Registrar retiro',
      })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.ejecutarRetiro(
          this.api.registrarRetiro(compra.id),
          'Retiro registrado. La venta pasó a Entregada.',
        ),
      );
  }

  /** Informa a Tiendanube en el momento el aviso pendiente de la compra. */
  protected informarAhora(): void {
    const compra = this.compra();
    if (!compra || this.informando()) return;
    this.informando.set(true);
    this.api
      .informarEnvio(compra.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (actual) => {
          this.informando.set(false);
          this.compraTienda.reload();
          if (actual.seguimiento?.avisos === 'INFORMADO') {
            this.toast.exito('Aviso informado a Tiendanube.');
          } else {
            this.toast.error('Tiendanube no aceptó el aviso. Se reintenta automáticamente.');
          }
        },
        error: (error: unknown) => {
          this.informando.set(false);
          this.compraTienda.reload();
          this.toast.error(textoDeError(codigoDe(error)));
        },
      });
  }

  /**
   * Ejecuta una acción del retiro y vuelve a consultar la venta: su compra se consulta de nuevo con ella, porque su
   * solicitud depende de la venta.
   */
  private ejecutarRetiro(accion: Observable<CompraTiendaDto>, aviso: string): void {
    this.enCurso.set(true);
    this.errorAccion.set(null);
    accion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.enCurso.set(false);
        this.detalle.reload();
        this.toast.exito(aviso);
      },
      error: (error: unknown) => {
        this.alFallar(error);
      },
    });
  }

  /** Ejecuta una acción que devuelve la venta actualizada y la muestra sin volver a consultarla. */
  private ejecutar(
    accion: Observable<VentaDetalleDto>,
    alTerminar: (venta: VentaDetalleDto) => void,
  ): void {
    this.enCurso.set(true);
    this.errorAccion.set(null);
    this.rechazado.set(false);
    accion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (venta) => {
        this.enCurso.set(false);
        this.detalle.set({ datos: venta });
        alTerminar(venta);
      },
      error: (error: unknown) => this.alFallar(error),
    });
  }

  private alFallar(error: unknown): void {
    this.enCurso.set(false);
    const codigo = codigoDe(error);
    if (codigo === 'VENTA_COBRO_RECHAZADO') {
      // La venta sigue pendiente, ya sin cobro en proceso: se vuelve a consultar para ofrecer otro medio de pago
      this.rechazado.set(true);
      this.detalle.reload();
      return;
    }
    this.errorAccion.set(
      textoDeErrorConDetalle(codigo, error instanceof ApiError ? error.detalle : null),
    );
  }
}
