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
import { Observable, catchError, filter, of, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { ESTADO_PEDIDO, ESTADO_VENTA } from '@core/estados/estados';
import {
  NOMBRE_CANAL,
  NOMBRE_DOCUMENTO_DESTINATARIO,
  NOMBRE_OPERADOR,
} from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { domicilioDe, localidadDe } from '@core/formatters/direccion';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { ESTADO_AVISOS_TIENDA, avisoPendiente, estadoEnTienda } from '@core/ventas/envio-tienda';
import { Respuesta } from '@shared/data-access/api.types';
import {
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  Panel,
  Sello,
  Skeleton,
  Tabla,
  ToastService,
} from '@shared/ui';
import { abrirDespacharPedido } from '../components/despachar-pedido';
import { abrirEditarBultos } from '../components/editar-bultos';
import { abrirEditarPedido } from '../components/editar-pedido';
import {
  BultoDto,
  CompraTiendaDto,
  LineaPedidoDto,
  PedidoDetalleDto,
} from '../data-access/models/pedidos.dto';
import { AccionPedido, PedidosApi } from '../data-access/pedidos.api';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

const FORMATO_MEDIDA = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const medida = (valor: number) => FORMATO_MEDIDA.format(valor);

/** Confirmación y aviso de cada cambio de estado que no abre un drawer. */
const CAMBIOS: Record<
  AccionPedido,
  { titulo: string; accion: string; aviso: string; peligro?: boolean }
> = {
  preparar: {
    titulo: 'Confirmar la preparación',
    accion: 'Confirmar preparación',
    aviso: 'Preparación confirmada.',
  },
  entregar: {
    titulo: 'Registrar la entrega',
    accion: 'Registrar entrega',
    aviso: 'Entrega registrada. La venta pasó a Entregada.',
  },
  'no-entregado': {
    titulo: 'Registrar el pedido como no entregado',
    accion: 'Registrar no entregado',
    aviso: 'Pedido registrado como no entregado.',
    peligro: true,
  },
  reintentar: {
    titulo: 'Despachar nuevamente',
    accion: 'Despachar nuevamente',
    aviso: 'Pedido despachado nuevamente.',
  },
};

/**
 * Detalle de un pedido (patrón Detalle, mockup 04; CUU2.2): líneas y bultos en la columna principal, envío, destinatario,
 * seguimiento y venta en la lateral. El pedido de la tienda online informa, después del envío, lo comunicado a Tiendanube
 * (mockups 232 a 234 y 239; decisiones de implementación, `ENVIO_TIENDANUBE`). Las acciones de la cabecera dependen del estado (RNS-ENV-02): preparar con
 * los bultos, despachar con el operador, registrar la entrega o su falta y despachar nuevamente.
 */
@Component({
  selector: 'app-pedido-detalle-page',
  imports: [
    RouterLink,
    Cabecera,
    Panel,
    Tabla,
    CeldaTabla,
    Sello,
    Alerta,
    Boton,
    EstadoVacio,
    Skeleton,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pedido-detalle-page.html',
  styleUrl: './pedido-detalle-page.scss',
})
export default class PedidoDetallePage {
  private readonly api = inject(PedidosApi);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Identificador del pedido, tomado de la ruta. */
  readonly id = input.required<string>();

  protected readonly detalle = httpResource<Respuesta<PedidoDetalleDto>>(() =>
    this.api.obtenerUrl(Number(this.id())),
  );
  protected readonly pedido = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly inexistente = computed(
    () => codigoDe(this.detalle.error()) === 'NO_ENCONTRADO',
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  /** Compra de la tienda online del pedido, con lo informado a Tiendanube; solo en los pedidos de la tienda. */
  protected readonly compraTienda = httpResource<Respuesta<CompraTiendaDto | null>>(() => {
    const pedido = this.pedido();
    return pedido?.canal === 'ECOMMERCE_PROPIO'
      ? this.api.compraTiendaUrl(pedido.ventaId)
      : undefined;
  });
  protected readonly compra = computed(() =>
    this.compraTienda.hasValue() ? this.compraTienda.value().datos : null,
  );
  protected readonly seguimiento = computed(() => this.compra()?.seguimiento ?? null);
  protected readonly estadoAvisos = computed(() => {
    const s = this.seguimiento();
    return s ? ESTADO_AVISOS_TIENDA[s.avisos] : null;
  });
  protected readonly estadoEnTienda = estadoEnTienda;
  protected readonly avisoPendiente = avisoPendiente;
  /** El aviso pendiente se informa en el momento si no se concretó o todavía espera la sincronización. */
  protected readonly informaAhora = computed(() => {
    const avisos = this.seguimiento()?.avisos;
    return avisos === 'NO_INFORMADO' || avisos === 'PENDIENTE';
  });
  protected readonly informando = signal(false);

  constructor() {
    nombrarMiga(() => {
      const pedido = this.pedido();
      return pedido ? `Pedido de la venta ${pedido.venta}` : null;
    });
  }

  protected readonly estado = computed(() => {
    const pedido = this.pedido();
    return pedido ? ESTADO_PEDIDO[pedido.estado] : null;
  });
  protected readonly estadoVenta = computed(() => {
    const pedido = this.pedido();
    return pedido ? ESTADO_VENTA[pedido.estadoVenta] : null;
  });
  /**
   * RNS-ENV-13: antes del despacho, quien ajusta el stock accede desde cada línea al ajuste manual de su variante, para
   * corregir una diferencia encontrada en la verificación física.
   */
  protected readonly ajustaStock = computed(
    () => this.auth.puede('stock:ajustar') && (this.pendiente() || this.preparado()),
  );
  /** Quien consulta ventas abre el detalle de la venta del pedido. */
  protected readonly veVenta = computed(
    () => this.auth.puede('ventas:leer') || this.auth.puede('ventas:registrar'),
  );

  protected readonly bajada = computed(() => {
    const p = this.pedido();
    if (!p) return null;
    const fecha = new FechaPipe().transform(p.fechaVenta);
    const destino = `${p.nombreDestinatario}, ${localidadDe(p.direccionDestino)}`;
    const base = `Venta por ${NOMBRE_CANAL[p.canal]} del ${fecha}, con destino a ${destino}.`;
    const compra = this.compra();
    return compra ? `${base} Compra n.º ${compra.numero} de Tiendanube.` : base;
  });

  // --- Acciones según el estado ----------------------------------------------------------------
  protected readonly enCurso = signal(false);
  protected readonly errorAccion = signal<string | null>(null);
  private readonly estadoActual = computed(() => this.pedido()?.estado ?? null);
  protected readonly pendiente = computed(() => this.estadoActual() === 'PENDIENTE_PREPARACION');
  protected readonly preparado = computed(() => this.estadoActual() === 'PREPARADO');
  protected readonly despachado = computed(() => this.estadoActual() === 'DESPACHADO');
  protected readonly noEntregado = computed(() => this.estadoActual() === 'NO_ENTREGADO');
  protected readonly editable = computed(() => {
    const estado = this.estadoActual();
    return estado !== null && estado !== 'ENTREGADO' && estado !== 'CANCELADO';
  });
  /** RNS-ENV-17: cancelado después de prepararse, sus bultos se deshacen en el depósito. */
  protected readonly canceladoConBultos = computed(() => {
    const p = this.pedido();
    return p?.estado === 'CANCELADO' && p.bultos > 0;
  });

  // --- Líneas y bultos -------------------------------------------------------------------------
  protected readonly columnasLineas: ColumnaTabla<LineaPedidoDto>[] = [
    { clave: 'producto', encabezado: 'Producto', principal: true },
    { clave: 'cantidad', encabezado: 'Cantidad', alinear: 'fin', valor: (l) => l.cantidad },
    { clave: 'subtotal', encabezado: 'Subtotal', alinear: 'fin' },
  ];
  protected readonly claveLinea = (l: LineaPedidoDto) => l.varianteId;
  protected readonly lineas = computed(() => this.pedido()?.lineas ?? []);
  protected readonly resumenLineas = computed(() => {
    const p = this.pedido();
    if (!p) return null;
    const productos = p.lineas.length === 1 ? '1 producto' : `${p.lineas.length} productos`;
    const unidades = p.unidades === 1 ? '1 unidad' : `${p.unidades} unidades`;
    return `${productos}, ${unidades}`;
  });

  protected readonly columnasBultos: ColumnaTabla<BultoDto>[] = [
    { clave: 'numero', encabezado: 'Bulto', principal: true },
    { clave: 'peso', encabezado: 'Peso', alinear: 'fin' },
    { clave: 'medidas', encabezado: 'Medidas', alinear: 'fin' },
    { clave: 'valor', encabezado: 'Valor declarado', alinear: 'fin' },
  ];
  protected readonly claveBulto = (b: BultoDto) => b.id;
  protected readonly bultos = computed(() => this.pedido()?.detalleBultos ?? []);
  protected readonly numeroDeBulto = (b: BultoDto) => this.bultos().indexOf(b) + 1;
  protected readonly pesoDe = (b: BultoDto) => `${medida(b.pesoKg)} kg`;
  protected readonly medidasDe = (b: BultoDto) =>
    `${medida(b.largoCm)} × ${medida(b.anchoCm)} × ${medida(b.altoCm)} cm`;
  protected readonly resumenBultos = computed(() => {
    const p = this.pedido();
    if (!p || p.bultos === 0) return null;
    const declarado = p.detalleBultos.reduce((suma, b) => suma + b.valorDeclarado, 0);
    const cantidad = p.bultos === 1 ? '1 bulto' : `${p.bultos} bultos`;
    return `${cantidad}, valor declarado ${formatearArs(declarado)}`;
  });

  // --- Datos de la columna lateral -------------------------------------------------------------
  protected readonly domicilioDe = domicilioDe;
  protected readonly localidadDe = localidadDe;
  protected readonly documentos = NOMBRE_DOCUMENTO_DESTINATARIO;
  protected readonly operadorDe = (p: PedidoDetalleDto) =>
    p.operadorLogistico ? NOMBRE_OPERADOR[p.operadorLogistico] : null;

  // --- Acciones ----------------------------------------------------------------------------------
  protected editarBultos(): void {
    const p = this.pedido();
    if (!p || this.enCurso()) return;
    this.errorAccion.set(null);
    const propuesto$ =
      p.detalleBultos.length > 0
        ? of(null)
        : this.api.bultoPropuesto(p.id).pipe(catchError(() => of(null)));
    propuesto$
      .pipe(
        switchMap((propuesto) =>
          abrirEditarBultos(this.dialogo, {
            venta: p.venta,
            bultos: p.detalleBultos.map(({ pesoKg, largoCm, anchoCm, altoCm, valorDeclarado }) => ({
              pesoKg,
              largoCm,
              anchoCm,
              altoCm,
              valorDeclarado,
            })),
            propuesto,
            valorLineas: p.valorLineas,
          }),
        ),
        switchMap((bultos) => this.ejecutar(this.api.reemplazarBultos(p.id, bultos))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((ok) => ok && this.toast.exito('Bultos guardados.'));
  }

  protected despachar(): void {
    const p = this.pedido();
    if (!p || this.enCurso()) return;
    this.errorAccion.set(null);
    abrirDespacharPedido(this.dialogo, {
      venta: p.venta,
      bultos: p.bultos,
      compraTienda: this.compra()?.numero ?? null,
    })
      .pipe(
        switchMap((dto) => this.ejecutar(this.api.despachar(p.id, dto))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((ok) => ok && this.toast.exito('Pedido despachado.'));
  }

  protected editar(): void {
    const p = this.pedido();
    if (!p || this.enCurso()) return;
    this.errorAccion.set(null);
    abrirEditarPedido(this.dialogo, p)
      .pipe(
        switchMap((dto) => this.ejecutar(this.api.actualizar(p.id, dto))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((ok) => ok && this.toast.exito('Pedido modificado.'));
  }

  protected cambiarEstado(accion: AccionPedido): void {
    const p = this.pedido();
    if (!p || this.enCurso()) return;
    this.errorAccion.set(null);
    const cambio = CAMBIOS[accion];
    this.dialogo
      .confirmar({
        titulo: `${cambio.titulo} del pedido de la venta ${p.venta}`,
        mensaje: this.mensajeDe(accion, p),
        accion: cambio.accion,
        peligro: cambio.peligro,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.ejecutar(this.api.cambiarEstado(p.id, accion))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((ok) => ok && this.toast.exito(cambio.aviso));
  }

  /** Informa a Tiendanube en el momento el aviso pendiente de la compra del pedido. */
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

  private mensajeDe(accion: AccionPedido, p: PedidoDetalleDto): string {
    switch (accion) {
      case 'preparar': {
        const bultos = p.bultos === 1 ? '1 bulto' : `${p.bultos} bultos`;
        return `El pedido queda preparado en ${bultos}, que ya no se modifican, y listo para su despacho.`;
      }
      case 'entregar':
        return `El pedido queda entregado a ${p.nombreDestinatario} y la venta pasa a Entregada. Una venta entregada solo se revierte con una devolución.`;
      case 'no-entregado':
        return 'El pedido queda a la espera de un nuevo despacho o, si la mercadería vuelve al negocio, de la cancelación de la venta.';
      case 'reintentar':
        return 'El pedido vuelve a quedar despachado, con la fecha y la hora actuales.';
    }
  }

  /** Ejecuta una escritura, recarga el detalle y muestra el error en la cabecera. Emite si se completó. */
  private ejecutar(solicitud: Observable<PedidoDetalleDto>): Observable<boolean> {
    this.enCurso.set(true);
    return solicitud.pipe(
      switchMap(() => {
        this.enCurso.set(false);
        this.detalle.reload();
        this.compraTienda.reload();
        return of(true);
      }),
      catchError((error: unknown) => {
        this.enCurso.set(false);
        this.errorAccion.set(textoDeError(codigoDe(error)));
        this.detalle.reload();
        return of(false);
      }),
    );
  }
}
