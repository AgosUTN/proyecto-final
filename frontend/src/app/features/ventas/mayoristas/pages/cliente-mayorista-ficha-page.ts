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
import { filter, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { ESTADO_FACTURACION, ESTADO_VENTA, Estado } from '@core/estados/estados';
import { NOMBRE_CONDICION_IVA, NOMBRE_MEDIO } from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { CuitPipe, formatearCuit } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import {
  AccionMenu,
  AccionesFila,
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  MenuAcciones,
  OpcionSegmentado,
  Paginador,
  Panel,
  SeccionDePagina,
  SeccionPagina,
  SeccionesPagina,
  Segmentado,
  Sello,
  Skeleton,
  Tabla,
  ToastService,
} from '@shared/ui';
import { CobroDeCuota, abrirCobrarCuota } from '../components/cobrar-cuota';
import {
  CuentaCorrienteDto,
  CuotaPendienteDto,
  ReciboDto,
  VentaFilaDto,
} from '../data-access/models/ventas-mayoristas.dto';
import { VentasMayoristasApi } from '../data-access/ventas-mayoristas.api';

type Historial = 'compras' | 'cobros';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Ficha de un cliente mayorista con su cuenta corriente (patrón Detalle, mockup 04; CUU7.2, 7.3 y 7.5): cuotas
 * pendientes de cobro y compras en la columna principal; crédito y datos fiscales en la lateral. Desde esta pantalla se
 * registra el cobro de una cuota y se inicia una venta.
 */
@Component({
  selector: 'app-cliente-mayorista-ficha-page',
  imports: [
    RouterLink,
    Cabecera,
    Panel,
    SeccionesPagina,
    SeccionDePagina,
    Tabla,
    CeldaTabla,
    AccionesFila,
    MenuAcciones,
    Segmentado,
    Paginador,
    Sello,
    Alerta,
    Boton,
    EstadoVacio,
    Skeleton,
    ArsPipe,
    CuitPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cliente-mayorista-ficha-page.html',
  styleUrl: './cliente-mayorista-ficha-page.scss',
})
export default class ClienteMayoristaFichaPage {
  private readonly api = inject(VentasMayoristasApi);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Identificador del cliente, tomado de la ruta. */
  readonly id = input.required<string>();

  protected readonly condiciones = NOMBRE_CONDICION_IVA;

  protected readonly cuenta = httpResource<Respuesta<CuentaCorrienteDto>>(() =>
    this.api.cuentaCorrienteUrl(Number(this.id())),
  );
  protected readonly cliente = computed(() =>
    this.cuenta.hasValue() ? this.cuenta.value().datos : null,
  );
  protected readonly inexistente = computed(
    () => codigoDe(this.cuenta.error()) === 'NO_ENCONTRADO',
  );

  constructor() {
    nombrarMiga(() => this.cliente()?.razonSocial ?? null);
  }

  protected readonly errorCarga = computed(() =>
    this.cuenta.error() ? textoDeError(codigoDe(this.cuenta.error())) : null,
  );

  /** Situación del cliente: la suspensión por mora prevalece sobre su estado (RNS-CLI-05). */
  protected readonly estado = computed<Estado | null>(() => {
    const c = this.cliente();
    if (!c) return null;
    if (!c.activo) return { texto: 'Inactivo', tono: 'neutro' };
    return c.suspendido
      ? { texto: 'Suspendido por mora', tono: 'error' }
      : { texto: 'Activo', tono: 'exito' };
  });

  protected readonly bajada = computed(() => {
    const c = this.cliente();
    if (!c) return null;
    const cuit = `CUIT ${formatearCuit(c.cuit)}`;
    if (c.deuda === 0) {
      return c.limiteCredito === 0
        ? `${cuit}. Sin deuda. El cliente no opera a crédito.`
        : `${cuit}. Sin deuda, con un crédito disponible de ${formatearArs(c.creditoDisponible)}.`;
    }
    const cuotas =
      c.cuotasPendientes.length === 1 ? '1 cuota' : `${c.cuotasPendientes.length} cuotas`;
    return `${cuit}. Adeuda ${formatearArs(c.deuda)} en ${cuotas}, con un límite de crédito de ${formatearArs(c.limiteCredito)}.`;
  });

  /** RNS-CLI-05 y decisiones de implementación: compra el cliente activo, sin mora y con su condición frente al IVA. */
  protected readonly puedeComprar = computed(() => {
    const c = this.cliente();
    return !!c && c.activo && !c.suspendido && c.condicionIva !== null;
  });

  protected readonly plazo = computed(() => {
    const dias = this.cliente()?.plazoPagoDefault ?? 0;
    if (dias === 0) return 'Contado';
    return dias === 1 ? '1 día' : `${dias} días`;
  });

  // --- Cuotas pendientes -----------------------------------------------------------------------
  protected readonly cuotas = computed(() => this.cliente()?.cuotasPendientes ?? []);
  protected readonly columnasCuotas: ColumnaTabla<CuotaPendienteDto>[] = [
    { clave: 'venta', encabezado: 'Venta', principal: true },
    { clave: 'vencimiento', encabezado: 'Vencimiento' },
    { clave: 'importe', encabezado: 'Importe', alinear: 'fin', secundaria: true },
    { clave: 'cobrado', encabezado: 'Cobrado', alinear: 'fin', secundaria: true },
    { clave: 'saldo', encabezado: 'Saldo', alinear: 'fin' },
  ];
  protected readonly claveCuota = (c: CuotaPendienteDto) => c.id;
  protected readonly resumenCuotas = computed(() => {
    const cuotas = this.cuotas();
    const vencidas = cuotas.filter((c) => c.vencida).length;
    if (cuotas.length === 0) return null;
    const total = cuotas.length === 1 ? '1 cuota' : `${cuotas.length} cuotas`;
    if (vencidas === 0) return total;
    return `${total}, ${vencidas === 1 ? '1 vencida' : `${vencidas} vencidas`}`;
  });

  // --- Compras ---------------------------------------------------------------------------------
  /** El historial de compras es el listado de ventas, que exige su permiso de consulta. */
  protected readonly veCompras = computed(() => this.auth.puede('ventas:leer'));
  protected readonly pagina = signal(1);
  protected readonly tamanio = signal(5);
  protected readonly compras = httpResource<Paginado<VentaFilaDto>>(() =>
    this.veCompras()
      ? this.api.comprasUrl(Number(this.id()), this.pagina(), this.tamanio())
      : undefined,
  );
  protected readonly filasCompras = computed(() =>
    this.compras.hasValue() ? this.compras.value().datos : [],
  );
  protected readonly totalCompras = computed(() =>
    this.compras.hasValue() ? this.compras.value().total : 0,
  );

  /** Pestañas de la ficha en teléfono. */
  protected readonly secciones = computed<SeccionPagina[]>(() => [
    { id: 'cuotas', etiqueta: 'Cuotas', cuenta: this.cuotas().length || null },
    ...(this.veCompras()
      ? [{ id: 'compras', etiqueta: 'Compras', cuenta: this.totalCompras() || null }]
      : []),
    { id: 'cobros', etiqueta: 'Cobros', cuenta: this.totalRecibos() || null },
    { id: 'datos', etiqueta: 'Datos' },
  ]);
  protected readonly errorCompras = computed(() =>
    this.compras.error() ? textoDeError(codigoDe(this.compras.error())) : null,
  );
  protected readonly columnasCompras: ColumnaTabla<VentaFilaDto>[] = [
    { clave: 'numero', encabezado: 'Venta', principal: true },
    { clave: 'fecha', encabezado: 'Fecha' },
    { clave: 'total', encabezado: 'Total', alinear: 'fin' },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'facturacion', encabezado: 'Facturación', secundaria: true },
  ];
  protected readonly claveCompra = (v: VentaFilaDto) => v.id;
  protected readonly estadoDe = (v: VentaFilaDto) => ESTADO_VENTA[v.estado];
  protected readonly facturacionDe = (v: VentaFilaDto) => ESTADO_FACTURACION[v.estadoFacturacion];

  protected cambiarTamanio(tamanio: number): void {
    this.tamanio.set(tamanio);
    this.pagina.set(1);
  }

  // --- Cobros ----------------------------------------------------------------------------------
  /** Historial que se muestra en la segunda tabla; en teléfono lo elige la pestaña. */
  private readonly historialElegido = signal<Historial>('compras');
  protected readonly historial = computed<Historial>(() =>
    this.veCompras() ? this.historialElegido() : 'cobros',
  );
  protected readonly opcionesHistorial: OpcionSegmentado[] = [
    { valor: 'compras', etiqueta: 'Compras' },
    { valor: 'cobros', etiqueta: 'Cobros' },
  ];
  protected elegirHistorial(valor: string): void {
    this.historialElegido.set(valor as Historial);
  }

  protected readonly paginaRecibos = signal(1);
  protected readonly tamanioRecibos = signal(5);
  protected readonly recibos = httpResource<Paginado<ReciboDto>>(() =>
    this.api.recibosUrl(Number(this.id()), this.paginaRecibos(), this.tamanioRecibos()),
  );
  protected readonly filasRecibos = computed(() =>
    this.recibos.hasValue() ? this.recibos.value().datos : [],
  );
  protected readonly totalRecibos = computed(() =>
    this.recibos.hasValue() ? this.recibos.value().total : 0,
  );
  protected readonly errorRecibos = computed(() =>
    this.recibos.error() ? textoDeError(codigoDe(this.recibos.error())) : null,
  );
  protected readonly columnasRecibos: ColumnaTabla<ReciboDto>[] = [
    { clave: 'numero', encabezado: 'Recibo', principal: true },
    { clave: 'fecha', encabezado: 'Fecha' },
    { clave: 'cuota', encabezado: 'Cuota' },
    { clave: 'medio', encabezado: 'Medio de pago', secundaria: true },
    { clave: 'importe', encabezado: 'Importe', alinear: 'fin' },
  ];
  protected readonly claveRecibo = (r: ReciboDto) => r.id;
  protected readonly medioDe = (r: ReciboDto) => NOMBRE_MEDIO[r.medioPago];
  protected readonly urlDeRecibo = (r: ReciboDto) => this.api.urlDeRecibo(r.id);

  protected cambiarTamanioRecibos(tamanio: number): void {
    this.tamanioRecibos.set(tamanio);
    this.paginaRecibos.set(1);
  }

  protected accionesDeRecibo(recibo: ReciboDto): AccionMenu[] {
    const abrir = { etiqueta: 'Abrir recibo', alHacer: () => this.abrirRecibo(recibo.id) };
    return recibo.fechaAnulacion
      ? [abrir]
      : [abrir, { etiqueta: 'Anular', peligro: true, alHacer: () => this.anular(recibo) }];
  }

  private abrirRecibo(reciboId: number): void {
    window.open(this.api.urlDeRecibo(reciboId), '_blank', 'noopener');
  }

  private anular(recibo: ReciboDto): void {
    if (this.cobrando() !== null) return;
    this.errorCobro.set(null);
    this.dialogo
      .confirmar({
        titulo: `Anular el recibo ${recibo.numero}`,
        mensaje: `La cuota ${recibo.numeroCuota} de la venta ${recibo.venta} vuelve a adeudar ${formatearArs(recibo.importe)}. El recibo conserva su número y queda anulado. La acción es irreversible.`,
        accion: 'Anular recibo',
        cancelar: 'Volver',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.anularRecibo(recibo.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toast.exito('Recibo anulado.');
          this.actualizar();
        },
        error: (error: unknown) => {
          this.fallo.set('El recibo no se anuló.');
          this.errorCobro.set(textoDeError(codigoDe(error)));
          this.actualizar();
        },
      });
  }

  /** Un cobro o su anulación cambia la deuda, los recibos y el estado de las compras. */
  private actualizar(): void {
    this.cuenta.reload();
    this.recibos.reload();
    this.compras.reload();
  }

  // --- Cobro de una cuota (CUU7.5) -------------------------------------------------------------
  protected readonly cobrando = signal<number | null>(null);
  protected readonly errorCobro = signal<string | null>(null);
  protected readonly fallo = signal('El cobro no se registró.');

  protected cobrar(cuota: CuotaPendienteDto): void {
    const cliente = this.cliente();
    if (!cliente || this.cobrando() !== null) return;
    abrirCobrarCuota(this.dialogo, { cuota, cliente: cliente.razonSocial })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((datos) => this.registrarCobro(cuota, datos));
  }

  private registrarCobro(cuota: CuotaPendienteDto, { cobro, abrirRecibo }: CobroDeCuota): void {
    this.cobrando.set(cuota.id);
    this.errorCobro.set(null);
    this.api
      .cobrarCuota(cuota.ventaId, cuota.id, cobro)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (venta) => {
          this.cobrando.set(null);
          const cobrada = venta.cuotas.find((c) => c.id === cuota.id);
          // CUU7.5, camino 1.a: el cobro parcial informa la diferencia
          this.toast.exito(
            cobrada && cobrada.saldo > 0
              ? `Cobro parcial registrado. La cuota conserva un saldo de ${formatearArs(cobrada.saldo)}.`
              : 'Cobro registrado.',
          );
          if (abrirRecibo) this.abrirRecibo(venta.recibo.id);
          this.historialElegido.set('cobros');
          this.paginaRecibos.set(1);
          this.actualizar();
        },
        error: (error: unknown) => {
          this.cobrando.set(null);
          this.fallo.set('El cobro no se registró.');
          this.errorCobro.set(textoDeError(codigoDe(error)));
          this.cuenta.reload();
        },
      });
  }
}
