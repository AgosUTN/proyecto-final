import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { MedioPago, NOMBRE_MEDIO } from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ImportePipe, formatearImporte, leerImporte } from '@core/formatters/importe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import {
  LineaTicket,
  PRECIO_MAXIMO,
  aplicarPromocion,
  calcularTicket,
  conDosDecimales,
  precioPuntualDe,
} from '@core/ventas/ticket';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  InputCampo,
  OpcionSegmentado,
  Panel,
  RenglonTotal,
  SeccionDePagina,
  SeccionPagina,
  SeccionesPagina,
  Segmentado,
  ToastService,
  Totales,
} from '@shared/ui';
import {
  CuotaImpaga,
  ajustarImpagas,
  comoDia,
  diaMas,
  impagasDe,
} from '../data-access/cuotas-edicion';
import { aCentavos, sumaDeImpagas } from '../data-access/cuotas-edicion';
import { VENTA_DE_CANAL, lineasDeEdicion, lineasParaEditar } from '../data-access/edicion';
import {
  CuentaCorrienteDto,
  DatosFiscalesDto,
  MedioPagoDto,
  VarianteDto,
  VentaDetalleDto,
  VentaEdicionDto,
} from '../data-access/models/ventas.dto';
import { fuenteVariantes } from '../data-access/referencias';
import { VentasApi } from '../data-access/ventas.api';
import { DatosDelComprador } from './datos-comprador';
import { DatosDeEntrega } from './datos-entrega';
import { EditorCuotas } from './editor-cuotas';
import { EditorLineas } from './editor-lineas';

/** Lo que necesita el formulario de edición, ya consultado por la página. */
export interface DatosDeEdicion {
  venta: VentaDetalleDto;
  fiscales: DatosFiscalesDto;
  medios: MedioPagoDto[];
  /** El canal de la venta admite envíos (`requiere_envio`). */
  admiteEnvio: boolean;
  stock: VarianteDto[];
  /** Crédito del cliente de una venta mayorista. */
  cuenta: CuentaCorrienteDto | null;
}

type Seccion = 'productos' | 'cliente' | 'cuotas' | 'cambios';

const redondear = (importe: number) => aCentavos(importe) / 100;

/**
 * Formulario de edición de una venta no facturada (mockups 162 a 168; decisiones de implementación, VENTA). En la
 * columna principal, los productos y, según la venta, el comprador con la entrega o las cuotas pactadas; en la lateral,
 * los importes que resultan, la diferencia con lo cobrado, el medio de pago y el motivo. En teléfono, una pestaña por
 * grupo.
 */
@Component({
  selector: 'app-editar-venta',
  imports: [
    RouterLink,
    Cabecera,
    Panel,
    Alerta,
    Boton,
    BarraAcciones,
    Campo,
    InputCampo,
    Segmentado,
    Totales,
    SeccionesPagina,
    SeccionDePagina,
    EditorLineas,
    EditorCuotas,
    DatosDelComprador,
    DatosDeEntrega,
    ArsPipe,
    ImportePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './editar-venta.html',
  styleUrl: './editar-venta.scss',
})
export class EditarVenta implements OnInit {
  private readonly api = inject(VentasApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly datos = input.required<DatosDeEdicion>();
  /** La venta cambió mientras se editaba: se piden de nuevo sus datos. */
  readonly recargar = output<void>();

  private readonly comprador = viewChild(DatosDelComprador);
  private readonly entrega = viewChild(DatosDeEntrega);
  private readonly paginas = viewChild.required(SeccionesPagina);

  protected readonly venta = computed(() => this.datos().venta);
  protected readonly mayorista = computed(() => this.venta().clienteMayoristaId !== null);
  protected readonly deLaTienda = computed(() => this.venta().canal === 'ECOMMERCE_PROPIO');
  /** La entrega se edita si el canal admite envíos o si la venta ya lleva uno. */
  protected readonly conEntrega = computed(
    () => this.datos().admiteEnvio || this.venta().entrega !== null,
  );
  protected readonly cobrada = computed(() => this.venta().estado !== 'PENDIENTE');

  protected readonly bajada = computed(() => {
    const venta = this.venta();
    const fecha = new FechaPipe();
    const cliente = this.mayorista() ? ` a ${venta.cliente}` : '';
    const situacion = this.mayorista()
      ? `por ${formatearArs(venta.totalNeto)}`
      : this.cobrada()
        ? `cobrada por ${formatearArs(venta.cobrado)}`
        : 'pendiente de cobro';
    const plazo = venta.edicion.hasta
      ? ` Edición disponible hasta el ${fecha.transform(venta.edicion.hasta, 'hora')}.`
      : '';
    return `${VENTA_DE_CANAL[venta.canal]} del ${fecha.transform(venta.fecha, 'hora')}${cliente}, ${situacion}.${plazo}`;
  });

  // --- Líneas ----------------------------------------------------------------------------------
  protected readonly variantes = fuenteVariantes((consulta) => this.api.buscarVariantes(consulta));
  protected readonly registradas = computed(() =>
    lineasParaEditar(this.venta(), this.datos().stock),
  );
  protected readonly lineas = signal<LineaTicket[]>([]);

  // --- Importes --------------------------------------------------------------------------------
  /** Costo de envío de una venta mayorista; en las demás, lo informan los datos de la entrega. */
  protected readonly envioMayorista = signal(0);
  private readonly totalEnvio = computed(() =>
    this.mayorista() ? this.envioMayorista() : (this.entrega()?.costo() ?? this.venta().totalEnvio),
  );
  /** La venta conserva la forma en que se calculó su IVA, como en la API. */
  private readonly incluyenIva = computed(() =>
    this.venta().totalImpuestos > 0
      ? this.venta().preciosIncluyenIva
      : this.datos().fiscales.preciosIncluyenIva,
  );
  protected readonly totales = computed(() =>
    calcularTicket(
      this.lineas(),
      {
        alicuotaIvaGeneral: this.datos().fiscales.alicuotaIvaGeneral,
        preciosIncluyenIva: this.incluyenIva(),
      },
      this.totalEnvio(),
    ),
  );
  protected readonly subtotales = computed(() => {
    const { subtotales } = this.totales();
    return new Map(this.lineas().map((l, i) => [l.varianteId, subtotales[i] ?? 0]));
  });
  protected readonly resumen = computed(() => {
    const { productos, unidades } = this.totales();
    return `${productos === 1 ? '1 producto' : `${productos} productos`}, ${unidades === 1 ? '1 unidad' : `${unidades.toLocaleString('es-AR')} unidades`}`;
  });
  protected readonly renglones = computed<RenglonTotal[]>(() => {
    const t = this.totales();
    const renglones: RenglonTotal[] = [{ etiqueta: 'Subtotal', valor: formatearArs(t.bruto) }];
    if (t.descuentos > 0) {
      renglones.push({ etiqueta: 'Descuentos', valor: formatearArs(-t.descuentos) });
    }
    if (t.envio > 0) renglones.push({ etiqueta: 'Envío', valor: formatearArs(t.envio) });
    if (!this.incluyenIva()) renglones.push({ etiqueta: 'IVA', valor: formatearArs(t.iva) });
    return renglones;
  });
  /**
   * Lo que resta cobrar (positivo) o devolver (negativo) por la edición. En una venta mayorista, lo que aumenta el
   * total se agrega a sus cuotas.
   */
  protected readonly diferencia = computed(() => {
    if (!this.cobrada()) return 0;
    const diferencia = redondear(this.totales().total - this.venta().cobrado);
    return this.mayorista() ? Math.min(0, diferencia) : diferencia;
  });

  // --- Comprador -------------------------------------------------------------------------------
  /** Como al registrar la venta: el importe exige identificar al comprador si la venta se factura. */
  protected readonly requiereIdentificacion = computed(() => {
    if (this.mayorista() || this.deLaTienda()) return false;
    const { montoIdentificacionConsumidorFinal, montoMaximoTicket } = this.datos().fiscales;
    const total = this.totales().total;
    const superaTicket = montoMaximoTicket !== null && total > montoMaximoTicket;
    const seFactura = this.venta().estadoFacturacion !== 'SIN_FACTURAR' || superaTicket;
    return seFactura && total >= montoIdentificacionConsumidorFinal;
  });

  // --- Cuotas y crédito (venta mayorista) ------------------------------------------------------
  protected readonly diaDeLaVenta = computed(() => comoDia(new Date(this.venta().fecha)));
  /** Vencimiento de una cuota nueva: desde hoy, con el plazo de pago del cliente (RNS-CLI-04). */
  protected readonly vencimientoNueva = computed(() =>
    diaMas(new Date(), this.datos().cuenta?.plazoPagoDefault ?? 0),
  );
  /** Lo que suman las cuotas impagas. Negativo si el total es menor que lo cobrado. */
  protected readonly resto = computed(() => {
    const total = this.totales().total;
    const venta = this.venta();
    if (total < venta.cobrado) return redondear(total - venta.cobrado);
    const pagado = venta.cuotas
      .filter((cuota) => cuota.fechaPago !== null)
      .reduce((suma, cuota) => suma + cuota.importeCobrado, 0);
    return redondear(total - pagado);
  });
  protected readonly cuotasPropias = signal<CuotaImpaga[] | null>(null);
  protected readonly impagas = computed<CuotaImpaga[]>(() => {
    if (this.resto() <= 0) return [];
    return (
      this.cuotasPropias() ??
      ajustarImpagas(impagasDe(this.venta().cuotas), this.resto(), this.vencimientoNueva())
    );
  });
  protected readonly errorCuotas = signal<string | null>(null);

  /** Crédito que la edición agrega a la deuda del cliente: solo ese aumento se controla (RNS-CLI-03). */
  protected readonly aumentoDeCredito = computed(() => {
    const venta = this.venta();
    const antes = venta.cuotas.reduce((suma, cuota) => suma + cuota.saldo, 0);
    return redondear(Math.max(0, this.totales().total - venta.cobrado) - antes);
  });
  protected readonly excedente = computed(() => {
    const cuenta = this.datos().cuenta;
    const aumento = this.aumentoDeCredito();
    if (!cuenta || aumento <= 0) return 0;
    return Math.max(0, redondear(cuenta.deuda + aumento - cuenta.limiteCredito));
  });
  protected readonly creditoRestante = computed(() => {
    const cuenta = this.datos().cuenta;
    if (!cuenta) return 0;
    return Math.max(0, redondear(cuenta.limiteCredito - cuenta.deuda - this.aumentoDeCredito()));
  });
  protected readonly autoriza = signal(false);

  // --- Medio de pago ---------------------------------------------------------------------------
  protected readonly nombreMedio = NOMBRE_MEDIO;
  protected readonly medioPago = signal<MedioPago>('EFECTIVO');
  /** Motivo por el que el medio de pago no se modifica, o `null` si se elige. */
  protected readonly medioFijo = computed(() => {
    if (this.deLaTienda()) return 'No se modifica porque el cobro lo realizó Tiendanube.';
    const registrado = this.datos().medios.find((m) => m.nombre === this.venta().medioPago);
    return this.cobrada() && registrado?.requiereProcesamiento
      ? 'No se modifica porque el cobro lo realizó el procesador de pagos.'
      : null;
  });
  /** Una venta cobrada o mayorista no pasa a un medio que requiere procesar el cobro. */
  protected readonly opcionesMedio = computed<OpcionSegmentado[]>(() =>
    this.datos()
      .medios.filter(
        (medio) => !medio.requiereProcesamiento || (!this.cobrada() && !this.mayorista()),
      )
      .map((medio) => ({ valor: medio.nombre, etiqueta: NOMBRE_MEDIO[medio.nombre] })),
  );

  // --- Motivo y guardado -----------------------------------------------------------------------
  protected readonly motivo = signal('');
  protected readonly errorMotivo = signal<string | null>(null);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly desactualizada = signal(false);

  protected readonly secciones = computed<SeccionPagina[]>(() => [
    { id: 'productos', etiqueta: 'Productos', cuenta: this.lineas().length },
    this.mayorista()
      ? {
          id: 'cuotas',
          etiqueta: 'Cuotas',
          cuenta: this.venta().cuotas.filter((c) => c.fechaPago).length + this.impagas().length,
          errores: this.errorCuotas() ? 1 : 0,
        }
      : {
          id: 'cliente',
          etiqueta: this.conEntrega() ? 'Comprador y entrega' : 'Comprador',
          errores: (this.comprador()?.conErrores() ?? 0) + (this.entrega()?.conErrores() ?? 0),
        },
    { id: 'cambios', etiqueta: 'Cambios', errores: this.errorMotivo() ? 1 : 0 },
  ]);

  ngOnInit(): void {
    this.lineas.set(this.registradas());
    this.envioMayorista.set(this.venta().totalEnvio);
    this.medioPago.set(this.venta().medioPago);
  }

  /** Promoción vigente de una línea nueva. Si la consulta falla, la aplica la API al guardar. */
  protected consultarPromocion(varianteId: number): void {
    // Como al registrarlas: la venta mayorista y la de la tienda online no llevan promociones
    if (this.mayorista() || this.deLaTienda()) return;
    const linea = this.lineas().find((l) => l.varianteId === varianteId);
    if (!linea) return;
    const { cantidad, precioUnitario } = linea;
    this.api
      .descuentoVigente(varianteId, cantidad, precioPuntualDe(linea))
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((vigente) => {
        if (!vigente) return;
        this.lineas.update((lineas) =>
          aplicarPromocion(lineas, { varianteId, cantidad, precioUnitario }, vigente.descuento),
        );
      });
  }

  protected cambiarEnvio(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const envio = leerImporte(campo.value);
    if (envio !== null && envio >= 0 && envio <= PRECIO_MAXIMO && conDosDecimales(envio)) {
      this.envioMayorista.set(envio);
    }
    campo.value = formatearImporte(this.envioMayorista());
  }

  protected cambiarCuotas(cuotas: CuotaImpaga[] | null): void {
    this.cuotasPropias.set(cuotas);
    this.errorCuotas.set(null);
  }

  protected elegirMedio(medio: string): void {
    this.medioPago.set(medio as MedioPago);
  }

  protected escribirMotivo(evento: Event): void {
    this.motivo.set((evento.target as HTMLTextAreaElement).value);
    if (this.motivo().trim()) this.errorMotivo.set(null);
  }

  protected alternarAutorizacion(evento: Event): void {
    this.autoriza.set((evento.target as HTMLInputElement).checked);
  }

  protected guardar(): void {
    if (this.guardando() || !this.validar()) return;
    this.guardando.set(true);
    this.error.set(null);
    const venta = this.venta();
    this.api
      .editar(venta.id, this.edicion())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toasts.exito(`Cambios guardados en la venta ${venta.numero}.`);
          void this.router.navigate(['/ventas', venta.id]);
        },
        error: (error: unknown) => this.alFallar(error),
      });
  }

  private edicion(): VentaEdicionDto {
    const mayorista = this.mayorista();
    return {
      version: this.venta().version,
      motivo: this.motivo().trim(),
      medioPago: this.medioPago(),
      lineas: lineasDeEdicion(this.lineas()),
      totalEnvio: this.totalEnvio(),
      entrega: mayorista ? null : (this.entrega()?.valor() ?? null),
      receptor: mayorista ? null : (this.comprador()?.valor() ?? null),
      cuotas:
        mayorista && this.resto() >= 0
          ? this.impagas().map(({ importe, fechaVencimiento }) => ({ importe, fechaVencimiento }))
          : null,
      autorizaExcesoCredito: this.excedente() > 0 && this.autoriza(),
    };
  }

  /** Controles previos al envío. Los mismos controles los repite la API. */
  private validar(): boolean {
    this.error.set(null);
    if (this.lineas().length === 0 || this.totales().total <= 0) {
      this.error.set(
        this.lineas().length === 0
          ? 'La venta conserva al menos un producto. Para dejarla sin efecto corresponde cancelarla.'
          : textoDeError('VENTA_TOTAL_INVALIDO'),
      );
      this.irA('productos');
      return false;
    }
    const comprador = this.comprador()?.validar() ?? true;
    const entrega = this.entrega()?.validar() ?? true;
    const cuotas = !this.mayorista() || this.validarCuotas();
    const motivo = this.motivo().trim() !== '';
    this.errorMotivo.set(motivo ? null : 'Campo obligatorio.');
    if (!comprador || !entrega) {
      this.irA('cliente', () => (comprador ? this.entrega() : this.comprador())?.enfocarError());
      return false;
    }
    if (!cuotas) {
      this.irA('cuotas');
      return false;
    }
    if (!motivo) {
      this.irA('cambios', () => document.getElementById('motivo-edicion')?.focus());
      return false;
    }
    return true;
  }

  private validarCuotas(): boolean {
    this.errorCuotas.set(null);
    if (this.resto() <= 0) return true;
    const cuotas = this.impagas();
    if (aCentavos(sumaDeImpagas(cuotas)) !== aCentavos(this.resto())) {
      this.errorCuotas.set(textoDeError('VENTA_CUOTAS_NO_COINCIDEN'));
      return false;
    }
    if (cuotas.some((cuota) => cuota.importe < cuota.cobrado)) {
      this.errorCuotas.set(textoDeError('VENTA_CUOTA_MENOR_A_LO_COBRADO'));
      return false;
    }
    const dias = [this.diaDeLaVenta(), ...cuotas.map((cuota) => cuota.fechaVencimiento)];
    if (dias.some((dia, i) => i > 0 && dia < dias[i - 1])) {
      this.errorCuotas.set(textoDeError('VENTA_VENCIMIENTO_INVALIDO'));
      return false;
    }
    return true;
  }

  private alFallar(error: unknown): void {
    this.guardando.set(false);
    const codigo = error instanceof ApiError ? error.code : '';
    const campos = error instanceof ApiError ? (error.campos ?? {}) : {};
    this.desactualizada.set(codigo === 'VENTA_MODIFICADA');

    if (Object.keys(campos).some((campo) => campo.startsWith('cuotas'))) {
      this.errorCuotas.set(textoDeError(codigo));
      this.irA('cuotas');
      return;
    }
    const comprador = this.comprador()?.mostrarErrores(campos) ?? false;
    const entrega = this.entrega()?.mostrarErrores({ campos }) ?? false;
    const linea = Object.keys(campos)
      .map((campo) => /^lineas\.(\d+)\./.exec(campo))
      .find(Boolean);
    const producto = linea ? this.lineas()[Number(linea[1])]?.producto : null;
    this.error.set(producto ? `${producto}. ${textoDeError(codigo)}` : textoDeError(codigo));
    if (comprador || entrega) {
      this.irA('cliente', () => (comprador ? this.comprador() : this.entrega())?.enfocarError());
    } else if (producto) {
      this.irA('productos');
    }
    window.scrollTo?.({ top: 0 });
  }

  /** Muestra la sección en teléfono y, con ella a la vista, ubica el foco. */
  private irA(seccion: Seccion, enfocar?: () => void): void {
    this.paginas().irA(seccion);
    if (enfocar) afterNextRender(enfocar, { injector: this.injector });
  }
}
