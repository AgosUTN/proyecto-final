import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Subscription, catchError, map, of, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import {
  IMPORTE_MAXIMO,
  TIPOS_DOCUMENTO,
  enCentavos,
  errorDeDocumento,
  subtotalDeLinea,
  sumarImportes,
  textoDelPlan,
} from '@core/compras/documento';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { diaDeHoy } from '@core/formatters/dia';
import { InputImporte } from '@core/formatters/importe.directive';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { cantidad } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from '@shared/forms/secciones';
import { applyServerErrors } from '@shared/forms/server-errors';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  DialogoService,
  EstadoVacio,
  FuenteReferencia,
  Icono,
  InputCampo,
  NombreIcono,
  OpcionSegmentado,
  SeccionFormularioPanel,
  SeccionesFormulario,
  Segmentado,
  SelectorReferencia,
  ToastService,
  Totales,
} from '@shared/ui';
import { LineaFacturaForm, LineasFactura, VistaLineaFactura } from '../components/lineas-factura';
import { LineaNotaForm, LineasNota, VistaLineaNota } from '../components/lineas-nota';
import {
  Asociacion,
  CANTIDAD_MAXIMA,
  CONCEPTO_IMPORTE,
  CONCEPTO_UNIDADES,
  ItemFactura,
  LINEAS_MAXIMAS,
  MOTIVO_MAXIMO,
  NUMERO_MAXIMO,
  PUNTO_VENTA_MAXIMO,
  REMITOS_MAXIMOS,
  conceptoDeIncidencia,
  cuotasDe,
  desvioDe,
  diferenciaConLineas,
  incidenciaDeConcepto,
  itemsDeOrden,
  itemsDeRemitos,
  lineasPropuestas,
  maximoConTolerancia,
  ordenesDeRemitos,
  textoDeCuotas,
  textoDeDesvio,
  textoDeSuperadas,
  totalDe,
} from '../data-access/comprobante';
import { ComprobantesProveedorApi } from '../data-access/comprobantes.api';
import {
  ComprobanteDetalleDto,
  ComprobanteFilaDto,
  CondicionPagoDto,
  Letra,
  LineaComprobanteDto,
  OrdenPorFacturarDto,
  PropuestaDto,
  ProveedorReferencia,
  RemitoPorFacturarDto,
  TipoComprobante,
} from '../data-access/models/comprobante.dto';
import {
  fuenteCondiciones,
  fuenteFacturas,
  fuenteItems,
  fuenteLineasFactura,
  fuenteOrdenes,
  fuenteProveedores,
  fuenteRemitos,
} from '../data-access/referencias';

type CampoComprobante =
  | 'proveedorId'
  | 'letra'
  | 'puntoVenta'
  | 'numero'
  | 'fechaEmision'
  | 'cae'
  | 'fechaVencimientoCae'
  | 'ordenId'
  | 'recepcionIds'
  | 'facturaId'
  | 'condicionPagoId'
  | 'importeNeto'
  | 'importeIva'
  | 'importeExento'
  | 'importePercepciones';

/** Documento que invoca una factura con orden. */
type Documento = Exclude<Asociacion, 'NINGUNA'>;

/** Control del documento, al pie de las líneas (mockup 44). */
interface Control {
  icono: NombreIcono;
  tono: 'exito' | 'adv' | 'neutro';
  titulo: string | null;
  texto: string;
}

const LETRAS: readonly Letra[] = ['A', 'B', 'C'];
const CIFRAS_PUNTO_VENTA = 4;
const CIFRAS_NUMERO = 8;

/** Número fiscal escrito con o sin los ceros a la izquierda: `3` o `0003`. */
function numeroFiscal(maximo: number) {
  return ({ value }: AbstractControl<string>): ValidationErrors | null => {
    if (!value.trim()) return { required: true };
    const numero = Number(value);
    return /^\d+$/.test(value.trim()) && numero >= 1 && numero <= maximo
      ? null
      : { numeroFiscal: { maximo } };
  };
}

function noFutura(control: AbstractControl<string>): ValidationErrors | null {
  return control.value > diaDeHoy() ? { futura: true } : null;
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Alta de la factura o la nota de crédito de un proveedor (mockup 44). La factura invoca lo que llegó antes que ella:
 * su orden de compra, los remitos o ninguno si es de servicios sin orden. Sus líneas se precargan desde ese documento y
 * se controlan contra la orden. La nota de crédito usa el mismo formulario e invoca la factura que acredita; con
 * `?factura=12` se abre con esa factura. El comprobante guardado no se modifica: su consulta es la ficha.
 */
@Component({
  selector: 'app-comprobante-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    SeccionesFormulario,
    SeccionFormularioPanel,
    Campo,
    InputCampo,
    InputImporte,
    SelectorReferencia,
    Segmentado,
    BarraAcciones,
    Boton,
    Icono,
    Alerta,
    EstadoVacio,
    ArsPipe,
    PorcentajePipe,
    Totales,
    LineasFactura,
    LineasNota,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './comprobante-form-page.html',
  styleUrl: './comprobante-form-page.scss',
})
export default class ComprobanteFormPage {
  private readonly api = inject(ComprobantesProveedorApi);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Query param `factura`: abre el alta como nota de crédito de esa factura. */
  readonly facturaInicial = input<string | undefined>(undefined, { alias: 'factura' });

  protected readonly hoy = diaDeHoy();
  protected readonly letras = LETRAS;
  protected readonly lineasMaximas = LINEAS_MAXIMAS;
  protected readonly remitosMaximos = REMITOS_MAXIMOS;
  protected readonly motivoMaximo = MOTIVO_MAXIMO;
  protected readonly tiposArchivo = TIPOS_DOCUMENTO.join(',');
  protected readonly textoDelPlan = textoDelPlan;

  protected readonly puedeSinOrden = computed(() => this.auth.puede('compras:registrar-sin-orden'));
  protected readonly puedeAprobar = computed(() => this.auth.puede('compras:aprobar-tolerancia'));

  // --- Formulario --------------------------------------------------------------------------
  protected readonly form = this.fb.group({
    proveedorId: this.fb.control<number | null>(null, Validators.required),
    letra: this.fb.control<Letra | null>(null),
    puntoVenta: this.fb.control('', numeroFiscal(PUNTO_VENTA_MAXIMO)),
    numero: this.fb.control('', numeroFiscal(NUMERO_MAXIMO)),
    fechaEmision: this.fb.control('', [Validators.required, noFutura]),
    cae: this.fb.control('', Validators.pattern(/^\s*\d{14}\s*$/)),
    fechaVencimientoCae: this.fb.control({ value: '', disabled: true }),
    sinOrden: this.fb.control(false),
    ordenId: this.fb.control<number | null>(null),
    recepcionIds: this.fb.control<number[]>([]),
    /** Orden de la factura cuando sus remitos reúnen ítems de más de una. */
    ordenDeRemitosId: this.fb.control<number | null>(null),
    facturaId: this.fb.control<number | null>(null),
    condicionPagoId: this.fb.control<number | null>(null),
    lineasFactura: this.fb.array<LineaFacturaForm>([]),
    lineasNota: this.fb.array<LineaNotaForm>([]),
    importeNeto: this.controlDeImporte(null),
    importeIva: this.controlDeImporte(null),
    importeExento: this.controlDeImporte(0),
    importePercepciones: this.controlDeImporte(0),
    motivoAprobacion: this.fb.control('', Validators.maxLength(MOTIVO_MAXIMO)),
  });

  /** Cambia con cada evento del formulario (valor, estado, errores del servidor, líneas agregadas o quitadas). */
  private readonly version = toSignal(this.form.events, { initialValue: null });
  private readonly valores = computed(() => {
    this.version();
    return this.form.getRawValue();
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  private readonly SECCIONES: SeccionCampos<CampoComprobante>[] = [
    {
      id: 'comprobante',
      etiqueta: 'Comprobante',
      campos: ['proveedorId', 'puntoVenta', 'numero', 'fechaEmision', 'cae', 'fechaVencimientoCae'],
      contar: () =>
        [this.errorLetra(), this.errorDocumento(), this.errorCondicion()].filter((e) => e !== null)
          .length,
    },
    {
      id: 'lineas',
      etiqueta: 'Líneas e importes',
      campos: ['importeNeto', 'importeIva', 'importeExento', 'importePercepciones'],
      contar: () => this.erroresDeLineas(),
    },
  ];
  protected readonly estado = estadoSecciones(this.form, this.SECCIONES, this.enviado, () => ({
    lineas: this.esNota() ? this.valores().lineasNota.length : this.valores().lineasFactura.length,
  }));
  private readonly ficha = viewChild(SeccionesFormulario);
  private readonly avisoTolerancia = viewChild<ElementRef<HTMLElement>>('avisoTolerancia');

  // --- Tipo de comprobante -------------------------------------------------------------------
  protected readonly opcionesTipo: OpcionSegmentado<TipoComprobante>[] = [
    { valor: 'FACTURA', etiqueta: 'Factura' },
    { valor: 'NOTA_CREDITO', etiqueta: 'Nota de crédito' },
  ];
  protected readonly tipo = signal<TipoComprobante>('FACTURA');
  /** Opción marcada en el control: vuelve a `tipo` si la persona cancela el cambio. */
  protected readonly tipoElegido = signal<TipoComprobante>('FACTURA');
  protected readonly esNota = computed(() => this.tipo() === 'NOTA_CREDITO');

  // --- Proveedor -----------------------------------------------------------------------------
  protected readonly fuenteProveedor = fuenteProveedores(this.api, () => this.esNota());
  protected readonly proveedor = signal<ProveedorReferencia | null>(null);
  protected readonly propuesta = signal<PropuestaDto | null>(null);
  protected readonly errorPropuesta = signal<string | null>(null);
  private pidiendoPropuesta?: Subscription;
  /**
   * Proveedor y tipo, como lista de uno: al cambiarlos, la plantilla crea los selectores de nuevo y no conserva las
   * cantidades ni las búsquedas del anterior.
   */
  protected readonly contextoDocumentos = computed(() => {
    const proveedor = this.proveedor();
    return proveedor ? [`${proveedor.id}-${this.tipo()}`] : [];
  });

  // --- Documentos que invoca la factura --------------------------------------------------------
  protected readonly opcionesAsociacion: OpcionSegmentado<Documento>[] = [
    { valor: 'ORDEN', etiqueta: 'Orden' },
    { valor: 'REMITOS', etiqueta: 'Remitos' },
  ];
  private readonly documento = signal<Documento>('ORDEN');
  protected readonly documentoElegido = signal<Documento>('ORDEN');
  protected readonly asociacion = computed<Asociacion>(() =>
    this.valores().sinOrden ? 'NINGUNA' : this.documento(),
  );

  private readonly idProveedor = () => this.proveedor()?.id ?? 0;
  protected readonly fuenteOrden = fuenteOrdenes(this.api, this.idProveedor);
  protected readonly fuenteRemito = fuenteRemitos(this.api, this.idProveedor);
  protected readonly fuenteFactura = fuenteFacturas(this.api, this.idProveedor);
  protected readonly fuenteCondicion = fuenteCondiciones(this.api);

  private readonly ordenElegida = signal<OrdenPorFacturarDto | null>(null);
  protected readonly orden = computed(() => {
    const orden = this.ordenElegida();
    return orden && this.valores().ordenId === orden.id ? orden : null;
  });
  /** Remitos elegidos alguna vez, por id, con sus ítems. */
  private readonly remitos = signal<ReadonlyMap<number, RemitoPorFacturarDto>>(new Map());
  private readonly remitosElegidos = computed(() =>
    this.valores().recepcionIds.flatMap((id) => this.remitos().get(id) ?? []),
  );
  /** Órdenes de los ítems de los remitos: con más de una, se elige la de la factura. */
  protected readonly ordenesDeRemitos = computed(() => ordenesDeRemitos(this.remitosElegidos()));
  private readonly ordenDeRemitos = computed(
    () => this.ordenesDeRemitos().find((o) => o.id === this.valores().ordenDeRemitosId) ?? null,
  );

  /** Orden de la que la factura copia la condición de pago; `null` si ninguna de sus líneas corresponde a una. */
  protected readonly ordenDeCondicion = computed(() => {
    if (this.asociacion() === 'ORDEN') return this.orden();
    if (this.asociacion() === 'NINGUNA') return null;
    const claves = this.valores().lineasFactura.map((l) => l.clave);
    const conOrden = claves.some((c) => c && this.itemDe(c)?.lineaOrdenId != null);
    return claves.length === 0 || conOrden ? this.ordenDeRemitos() : null;
  });
  /** La condición de pago se elige: la factura no tiene una orden de la cual copiarla. */
  protected readonly eligeCondicion = computed(
    () =>
      this.asociacion() === 'NINGUNA' ||
      (this.asociacion() === 'REMITOS' &&
        this.remitosElegidos().length > 0 &&
        this.ordenDeCondicion() === null),
  );
  protected readonly condicion = signal<CondicionPagoDto | null>(null);
  private readonly plan = computed(() => {
    if (!this.eligeCondicion()) return this.ordenDeCondicion();
    const condicion = this.condicion();
    return condicion && condicion.id === this.valores().condicionPagoId ? condicion : null;
  });
  protected readonly tasaMora = computed(
    () =>
      (this.eligeCondicion() ? null : this.ordenDeCondicion()?.tasaInteresMoraAnual) ??
      this.propuesta()?.tasaInteresMoraAnual ??
      null,
  );

  // --- Nota de crédito ---------------------------------------------------------------------------
  /** Factura que acredita la nota, con sus líneas. */
  protected readonly factura = signal<ComprobanteDetalleDto | null>(null);
  private pidiendoFactura?: Subscription;
  protected readonly errorFactura = signal<string | null>(null);
  protected readonly facturaActual = computed<ComprobanteFilaDto | null>(() => this.factura());
  protected readonly fuenteLineaFactura = fuenteLineasFactura(() => this.factura()?.lineas ?? []);

  // --- Comprobante escaneado -----------------------------------------------------------------------
  protected readonly archivo = signal<File | null>(null);
  protected readonly errorArchivo = signal<string | null>(null);

  // --- Líneas de la factura --------------------------------------------------------------------------
  /** Ítems de la orden o de los remitos que invoca la factura. */
  private readonly items = computed<ItemFactura[]>(() => {
    this.version();
    return this.leerItems();
  });
  /** Ítems con los que se precargaron las líneas: al cambiar los remitos, se actualiza solo lo que cambió. */
  private itemsCargados: readonly ItemFactura[] = [];
  /** Variantes elegidas que no figuran en los documentos, por clave. */
  private readonly sueltos = signal<ReadonlyMap<string, ItemFactura>>(new Map());
  /** Máximos que informó la API al rechazar la factura, si cambiaron mientras se cargaba. */
  private readonly maximosInformados = signal<ReadonlyMap<string, Partial<ItemFactura>>>(new Map());
  private readonly fuentes = new Map<LineaFacturaForm, FuenteReferencia<ItemFactura>>();

  private itemDe(clave: string | null): ItemFactura | null {
    if (clave === null) return null;
    return this.items().find((i) => i.clave === clave) ?? this.sueltos().get(clave) ?? null;
  }

  protected readonly vistasFactura = computed<VistaLineaFactura[]>(() => {
    this.version();
    return this.form.controls.lineasFactura.controls.map((control) => this.vistaDeFactura(control));
  });

  private readonly subtotalDeFactura = computed(() =>
    sumarImportes(this.vistasFactura().map((v) => v.subtotal)),
  );

  /** Neto contra lo que vale en la orden cada unidad facturada: la tolerancia total es por documento. */
  private readonly contraOrden = computed(() => {
    const deOrden = this.vistasFactura().filter((v) => v.item?.precioOrden != null);
    const tolerancia = this.propuesta()?.toleranciaTotal;
    const neto = this.valores().importeNeto;
    if (!deOrden.length || tolerancia === undefined || neto === null) return null;
    const valuacion = sumarImportes(
      deOrden.map((v) => subtotalDeLinea(v.control.controls.cantidad.value, v.item!.precioOrden)),
    );
    const maximo = maximoConTolerancia(valuacion, tolerancia);
    return {
      desvio: desvioDe(neto, valuacion),
      tolerancia,
      maximo,
      supera: enCentavos(neto) > enCentavos(maximo),
    };
  });

  private readonly superadas = computed(() => ({
    cantidades: this.vistasFactura().filter((v) => this.superaCantidad(v)).length,
    precios: this.vistasFactura().filter((v) => v.superaPrecio).length,
    total: this.contraOrden()?.supera ?? false,
  }));
  /** «La factura supera la tolerancia de precio en 1 línea.»; `null` si no supera ninguna. */
  protected readonly tituloTolerancia = computed(() =>
    this.esNota() ? null : textoDeSuperadas(this.superadas()),
  );

  // --- Líneas de la nota de crédito --------------------------------------------------------------------
  protected readonly vistasNota = computed<VistaLineaNota[]>(() => {
    this.version();
    return this.form.controls.lineasNota.controls.map((control) => this.vistaDeNota(control));
  });

  // --- Importes ---------------------------------------------------------------------------------------
  protected readonly subtotalLineas = computed(() =>
    this.esNota()
      ? sumarImportes(this.vistasNota().map((v) => v.subtotal))
      : this.subtotalDeFactura(),
  );
  protected readonly total = computed(() => totalDe(this.valores()));
  protected readonly diferencia = computed(() =>
    diferenciaConLineas(this.valores(), this.subtotalLineas()),
  );
  protected readonly textoDiferencia = computed(() => {
    const diferencia = this.diferencia();
    const importe = formatearArs(Math.abs(diferencia));
    return diferencia > 0
      ? `El neto más el exento supera en ${importe} la suma de las líneas.`
      : `El neto más el exento es ${importe} menor que la suma de las líneas.`;
  });
  /** Las sumas se controlan con las líneas y el neto cargados. */
  protected readonly controlaSumas = computed(
    () =>
      this.cantidadDeLineas() > 0 &&
      this.valores().importeNeto !== null &&
      (this.enviado() || this.form.controls.importeNeto.touched),
  );
  protected readonly errorImportes = computed(() => {
    if (this.controlaSumas() && this.diferencia() !== 0) return this.textoDiferencia();
    if (!this.enviado()) return null;
    if (this.valores().importeNeto !== null && this.total() <= 0) {
      return 'El importe total debe ser mayor que 0.';
    }
    if (this.total() > IMPORTE_MAXIMO) return textoDeError('COMPROBANTE_PROVEEDOR_MONTO_EXCEDIDO');
    const factura = this.factura();
    return this.esNota() && factura && this.total() > factura.importeAcreditable
      ? `La factura ${factura.denominacion} admite notas de crédito por hasta ${formatearArs(factura.importeAcreditable)}.`
      : null;
  });

  protected readonly controles = computed<Control[]>(() =>
    this.esNota() ? this.controlesDeNota() : this.controlesDeFactura(),
  );

  // --- Errores de los datos que dependen del tipo ---------------------------------------------------------
  protected readonly errorLetra = computed(() => {
    if (this.esNota() || !this.enviado() || !this.proveedor()) return null;
    return this.valores().letra === null ? 'Seleccionar la letra del comprobante.' : null;
  });
  /** Orden, remitos o factura que invoca el comprobante. */
  protected readonly errorDocumento = computed(() => {
    const valores = this.valores();
    const { ordenId, recepcionIds, facturaId } = this.form.controls;
    const control = this.esNota()
      ? facturaId
      : this.asociacion() === 'REMITOS'
        ? recepcionIds
        : ordenId;
    const servidor = control.errors?.['servidor'] as string | undefined;
    if (servidor) return textoDeError(servidor);
    if (!this.enviado() || !this.proveedor()) return null;
    if (this.esNota()) {
      return valores.facturaId === null ? 'Seleccionar la factura que acredita la nota.' : null;
    }
    if (this.asociacion() === 'ORDEN') {
      return valores.ordenId === null ? 'Seleccionar la orden de compra.' : null;
    }
    if (this.asociacion() === 'NINGUNA') return null;
    if (valores.recepcionIds.length === 0) return 'Seleccionar al menos un remito.';
    if (this.ordenDeCondicion() === null && !this.puedeSinOrden()) {
      return textoDeError('COMPROBANTE_PROVEEDOR_SIN_ORDEN_NO_PERMITIDA');
    }
    const claves = new Set(valores.lineasFactura.map((l) => l.clave));
    const orden = this.ordenDeRemitos()?.id ?? null;
    const sinLineas = this.remitosElegidos().find(
      (r) => !itemsDeRemitos([r], orden).some((i) => claves.has(i.clave)),
    );
    return sinLineas
      ? `El remito ${sinLineas.numeroRemito} no tiene líneas en la factura. Agregar una de sus variantes o quitar el remito.`
      : null;
  });
  protected readonly errorCondicion = computed(() => {
    this.version();
    const servidor = this.form.controls.condicionPagoId.errors?.['servidor'] as string | undefined;
    if (servidor) return textoDeError(servidor);
    if (this.esNota() || !this.enviado() || !this.proveedor() || !this.eligeCondicion())
      return null;
    return this.valores().condicionPagoId === null ? 'Seleccionar la condición de pago.' : null;
  });
  protected readonly errorLineas = computed(() =>
    this.enviado() && this.cantidadDeLineas() === 0
      ? 'El comprobante requiere al menos una línea.'
      : null,
  );
  /** Sin motivo, una tolerancia superada no se registra aunque la sesión pueda aprobarla. */
  protected readonly errorMotivo = computed(() => {
    const { motivoAprobacion } = this.valores();
    const control = this.form.controls.motivoAprobacion;
    if (this.tituloTolerancia() === null || !this.puedeAprobar()) return null;
    if (!(this.enviado() || control.touched)) return null;
    if (control.errors) return textoDeValidacion(control.errors);
    return motivoAprobacion.trim() ? null : 'Campo obligatorio.';
  });

  constructor() {
    const { cae, fechaVencimientoCae, recepcionIds, ordenDeRemitosId, ordenId, facturaId } =
      this.form.controls;
    // El vencimiento del CAE se informa solo con el CAE
    cae.valueChanges.pipe(takeUntilDestroyed()).subscribe((valor) => {
      if (valor.trim() && fechaVencimientoCae.disabled) fechaVencimientoCae.enable();
      else if (!valor.trim() && fechaVencimientoCae.enabled) fechaVencimientoCae.reset();
      if (!valor.trim()) fechaVencimientoCae.disable();
    });
    // Quitar un remito o cambiar la orden de la factura quita las líneas que ya no corresponden
    recepcionIds.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.precargarRemitos());
    ordenDeRemitosId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.precargarRemitos());
    ordenId.valueChanges.pipe(takeUntilDestroyed()).subscribe((id) => {
      if (id === null) this.quitarLineas();
    });
    facturaId.valueChanges.pipe(takeUntilDestroyed()).subscribe((id) => {
      if (id !== null) return;
      this.factura.set(null);
      this.quitarLineas();
    });
    effect(() => {
      const id = Number(this.facturaInicial());
      if (Number.isInteger(id) && id > 0) untracked(() => this.abrirNota(id));
    });
  }

  // --- Títulos -----------------------------------------------------------------------------------------------
  protected titulo(): string {
    return this.esNota() ? 'Nueva nota de crédito de proveedor' : 'Nueva factura de proveedor';
  }

  protected bajada(): string {
    return this.esNota()
      ? 'Acredita una factura del proveedor, por unidades o por importe. Queda imputada al registrarse y su importe suma al saldo a favor.'
      : 'Se controla contra la orden de compra y sus remitos. Al quedar imputada genera los compromisos de pago, uno por cuota.';
  }

  protected ayudaProveedor(): string | null {
    const proveedor = this.proveedor();
    const propuesta = this.propuesta();
    if (this.esNota() || !proveedor || !propuesta) return null;
    return `Según su condición tributaria corresponde la letra ${propuesta.letra}.`;
  }

  protected ayudaAsociacion(): string {
    return this.documento() === 'ORDEN'
      ? 'Orden, si la factura llegó antes que la mercadería o es de servicios.'
      : 'Remitos, si la mercadería llegó antes que la factura.';
  }

  protected ayudaRemitos(): string | null {
    const orden = this.ordenDeRemitos();
    if (!this.remitosElegidos().length) return null;
    return orden
      ? `La factura toma los ítems de la orden ${orden.numeroOrden}.`
      : 'Los remitos se registraron sin orden de compra.';
  }

  // --- Errores -------------------------------------------------------------------------------------------------
  protected errorDe(campo: CampoComprobante): string | null {
    const control = this.form.controls[campo];
    if (control.disabled || !(control.touched || this.enviado())) return null;
    const errores = control.errors;
    if (errores?.['futura']) return textoDeError('COMPROBANTE_PROVEEDOR_FECHA_FUTURA');
    if (errores?.['numeroFiscal']) {
      return `Número entre 1 y ${(errores['numeroFiscal'].maximo as number).toLocaleString('es-AR')}.`;
    }
    if (errores?.['pattern'] && campo === 'cae') return 'El CAE tiene 14 cifras.';
    return textoDeValidacion(errores);
  }

  private errorDeLinea(control: AbstractControl, regla: string | null = null): string | null {
    if (control.disabled) return null;
    const errores = control.errors;
    if (errores && (control.touched || this.enviado())) {
      if (errores['pattern']) return 'Debe ser un número entero.';
      if (errores['min']) return 'Debe ser mayor que 0.';
      return textoDeValidacion(errores);
    }
    return regla;
  }

  private cantidadDeLineas(): number {
    const { lineasFactura, lineasNota } = this.valores();
    return this.esNota() ? lineasNota.length : lineasFactura.length;
  }

  private erroresDeLineas(): number {
    const vistas = this.esNota() ? this.vistasNota() : this.vistasFactura();
    return (
      vistas.reduce(
        (suma, vista) => suma + Object.values(vista.errores).filter((e) => e !== null).length,
        0,
      ) +
      [this.errorLineas(), this.errorImportes(), this.errorMotivo()].filter((e) => e !== null)
        .length
    );
  }

  protected aviso(): string | null {
    return avisoDeErrores(this.estado());
  }

  // --- Tipo, proveedor y documentos -------------------------------------------------------------------------------
  /** Cambia entre factura y nota de crédito. Los datos fiscales se conservan; los documentos y las líneas, no. */
  protected cambiarTipo(opcion: string): void {
    const elegido = opcion as TipoComprobante;
    const anterior = this.tipo();
    this.tipoElegido.set(elegido);
    if (elegido === anterior) return;
    this.conConfirmacion(
      {
        titulo: 'Cambiar el tipo de comprobante',
        mensaje:
          'Las líneas dependen del tipo de comprobante. Al cambiarlo se quitan los documentos seleccionados y las líneas cargadas.',
        accion: 'Cambiar tipo',
      },
      () => {
        this.tipo.set(elegido);
        this.quitarDocumentos();
        const proveedor = this.proveedor();
        // Una factura nueva requiere un proveedor activo
        if (!this.esNota() && proveedor?.activo === false) {
          this.proveedor.set(null);
          this.form.controls.proveedorId.setValue(null);
        } else if (!this.esNota() && proveedor && !this.propuesta()) {
          this.cargarPropuesta(proveedor.id);
        }
      },
      () => this.tipoElegido.set(anterior),
    );
  }

  /** Elige el proveedor. Si cambia con documentos o líneas cargadas, pide confirmación y los quita. */
  protected elegirProveedor(elegido: ProveedorReferencia): void {
    const anterior = this.proveedor();
    if (anterior?.id === elegido.id) return;
    this.conConfirmacion(
      {
        titulo: 'Cambiar el proveedor',
        mensaje:
          'Los documentos y las líneas de un comprobante dependen de su proveedor. Al reemplazar a ' +
          `${anterior?.razonSocial} por ${elegido.razonSocial} se quitan los documentos seleccionados y las líneas cargadas.`,
        accion: 'Cambiar proveedor',
      },
      () => {
        this.proveedor.set(elegido);
        this.quitarDocumentos();
        this.propuesta.set(null);
        this.form.controls.letra.setValue(null);
        if (!this.esNota()) this.cargarPropuesta(elegido.id);
        if (!this.esNota() && this.form.controls.sinOrden.value) this.agregarLinea();
      },
      () => this.form.controls.proveedorId.setValue(anterior?.id ?? null),
    );
  }

  /** Letra, condición de pago habitual y tolerancia total del proveedor. */
  protected cargarPropuesta(proveedorId: number): void {
    this.pidiendoPropuesta?.unsubscribe();
    this.errorPropuesta.set(null);
    this.pidiendoPropuesta = this.api
      .propuesta(proveedorId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (propuesta) => {
          this.propuesta.set(propuesta);
          const { letra, condicionPagoId } = this.form.controls;
          if (letra.value === null) letra.setValue(propuesta.letra);
          if (condicionPagoId.value === null && propuesta.condicionPago) {
            this.condicion.set(propuesta.condicionPago);
            condicionPagoId.setValue(propuesta.condicionPago.id);
          }
        },
        error: (error: unknown) => this.errorPropuesta.set(textoDeError(codigoDe(error))),
      });
  }

  protected cambiarDocumento(opcion: string): void {
    const elegido = opcion as Documento;
    const anterior = this.documento();
    this.documentoElegido.set(elegido);
    if (elegido === anterior) return;
    this.conConfirmacion(
      {
        titulo: 'Cambiar el documento de la factura',
        mensaje:
          'La factura se registra contra su orden de compra o contra remitos. Al cambiarlo se quitan los documentos seleccionados y sus líneas.',
        accion: 'Cambiar documento',
      },
      () => {
        this.quitarDocumentos();
        this.documento.set(elegido);
      },
      () => this.documentoElegido.set(anterior),
    );
  }

  /** «Registrar sin orden»: solo servicios, con la condición de pago que se elige. */
  protected cambiarSinOrden(): void {
    const { sinOrden } = this.form.controls;
    const marcado = sinOrden.value;
    const aplicar = () => {
      this.quitarDocumentos();
      if (marcado && this.proveedor()) this.agregarLinea();
    };
    this.conConfirmacion(
      {
        titulo: marcado ? 'Registrar sin orden' : 'Registrar contra un documento',
        mensaje: marcado
          ? 'Una factura sin orden de compra ni remito solo admite servicios. Se quitan los documentos seleccionados y sus líneas.'
          : 'Las líneas pasan a tomarse de la orden de compra o de los remitos. Se quitan las líneas cargadas.',
        accion: marcado ? 'Registrar sin orden' : 'Seleccionar un documento',
      },
      aplicar,
      () => sinOrden.setValue(!marcado),
    );
  }

  /** Aplica un cambio que quita documentos y líneas; si los hay, primero pide confirmación. */
  private conConfirmacion(
    dialogo: { titulo: string; mensaje: string; accion: string },
    aplicar: () => void,
    deshacer: () => void,
  ): void {
    const { ordenId, recepcionIds, facturaId, lineasFactura, lineasNota } = this.form.getRawValue();
    const conDatos =
      ordenId !== null ||
      recepcionIds.length > 0 ||
      facturaId !== null ||
      lineasNota.length > 0 ||
      lineasFactura.some((l) => l.clave !== null);
    if (!conDatos) {
      aplicar();
      return;
    }
    this.dialogo
      .confirmar(dialogo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirma) => (confirma ? aplicar() : deshacer()));
  }

  private quitarDocumentos(): void {
    const { ordenId, recepcionIds, ordenDeRemitosId, facturaId } = this.form.controls;
    ordenId.setValue(null);
    recepcionIds.setValue([]);
    ordenDeRemitosId.setValue(null);
    facturaId.setValue(null);
    this.ordenElegida.set(null);
    this.remitos.set(new Map());
    this.pidiendoFactura?.unsubscribe();
    this.factura.set(null);
    this.errorFactura.set(null);
    this.quitarLineas();
  }

  private quitarLineas(): void {
    this.form.controls.lineasFactura.clear();
    this.form.controls.lineasNota.clear();
    this.fuentes.clear();
    this.sueltos.set(new Map());
    this.maximosInformados.set(new Map());
    this.itemsCargados = [];
  }

  // --- Orden y remitos --------------------------------------------------------------------------------------------
  protected elegirOrden(orden: OrdenPorFacturarDto): void {
    this.quitarLineas();
    this.ordenElegida.set(orden);
    this.precargar(this.leerItems());
  }

  protected agregarRemito(remito: RemitoPorFacturarDto): void {
    this.remitos.update((mapa) => new Map(mapa).set(remito.id, remito));
    this.precargarRemitos();
  }

  private precargarRemitos(): void {
    const { sinOrden, ordenDeRemitosId } = this.form.controls;
    if (sinOrden.value || this.documento() !== 'REMITOS') return;
    // Con la primera orden de los remitos alcanza, salvo que se elija otra
    const ordenes = ordenesDeRemitos(this.leerRemitos());
    if (!ordenes.some((o) => o.id === ordenDeRemitosId.value)) {
      const id = ordenes[0]?.id ?? null;
      if (id !== ordenDeRemitosId.value) {
        // Su cambio vuelve a precargar las líneas
        ordenDeRemitosId.setValue(id);
        return;
      }
    }
    this.precargar(this.leerItems());
  }

  private leerRemitos(): RemitoPorFacturarDto[] {
    return this.form.controls.recepcionIds.value.flatMap((id) => this.remitos().get(id) ?? []);
  }

  /**
   * Ítems de los documentos elegidos, leídos de los controles: al cambiar uno, los valores del formulario completo
   * todavía son los anteriores.
   */
  private leerItems(): ItemFactura[] {
    const { sinOrden, ordenId, ordenDeRemitosId } = this.form.controls;
    if (sinOrden.value) return [];
    const orden = this.ordenElegida();
    const invocados =
      this.documento() === 'REMITOS'
        ? itemsDeRemitos(this.leerRemitos(), ordenDeRemitosId.value)
        : orden && orden.id === ordenId.value
          ? itemsDeOrden(orden)
          : [];
    const informados = this.maximosInformados();
    return invocados.map((i) => ({ ...i, ...informados.get(i.clave) }));
  }

  /**
   * Lleva los ítems de los documentos a las líneas: agrega los nuevos, actualiza las cantidades que no se modificaron a
   * mano y quita las líneas que ya no corresponden. Una línea quitada a mano no vuelve a agregarse.
   */
  private precargar(items: readonly ItemFactura[]): void {
    const { lineasFactura } = this.form.controls;
    const anteriores = new Map(this.itemsCargados.map((i) => [i.clave, i]));
    const actuales = new Map(items.map((i) => [i.clave, i]));
    this.itemsCargados = items;
    for (let i = lineasFactura.length - 1; i >= 0; i--) {
      const { clave } = lineasFactura.at(i).getRawValue();
      if (clave !== null && !actuales.has(clave)) this.quitarLineaDeFactura(i);
    }
    for (const item of items) {
      const linea = lineasFactura.controls.find((l) => l.controls.clave.value === item.clave);
      const anterior = anteriores.get(item.clave);
      if (linea) {
        const { cantidad: unidades } = linea.controls;
        if (unidades.value === anterior?.pendiente) unidades.setValue(item.pendiente);
      } else if (!anterior && item.pendiente > 0) {
        lineasFactura.push(this.crearLineaDeFactura(item));
      }
    }
  }

  // --- Líneas de la factura ------------------------------------------------------------------------------------------
  protected agregarLinea(): void {
    if (this.cantidadDeLineas() >= LINEAS_MAXIMAS) return;
    if (this.esNota()) this.form.controls.lineasNota.push(this.crearLineaDeNota());
    else this.form.controls.lineasFactura.push(this.crearLineaDeFactura());
  }

  protected elegirItem({ linea, item }: { linea: LineaFacturaForm; item: ItemFactura }): void {
    if (!this.items().some((i) => i.clave === item.clave)) {
      this.sueltos.update((mapa) => new Map(mapa).set(item.clave, item));
    }
    const { cantidad: unidades, precioUnitario } = linea.controls;
    linea.controls.clave.setValue(item.clave);
    if (unidades.value === null && item.pendiente > 0) unidades.setValue(item.pendiente);
    if (precioUnitario.value === null && item.precioOrden !== null) {
      precioUnitario.setValue(item.precioOrden);
    }
  }

  protected quitarLinea(indice: number): void {
    if (this.esNota()) this.form.controls.lineasNota.removeAt(indice);
    else this.quitarLineaDeFactura(indice);
  }

  private quitarLineaDeFactura(indice: number): void {
    const { lineasFactura } = this.form.controls;
    this.fuentes.delete(lineasFactura.at(indice));
    lineasFactura.removeAt(indice);
  }

  private crearLineaDeFactura(item?: ItemFactura): LineaFacturaForm {
    return this.fb.group({
      clave: this.fb.control<string | null>(item?.clave ?? null, Validators.required),
      cantidad: this.controlDeCantidad(item?.pendiente ?? null),
      precioUnitario: this.controlDeImporte(item?.precioOrden ?? null),
    });
  }

  private controlDeCantidad(valor: number | null) {
    return this.fb.control<number | null>(valor, [
      Validators.required,
      Validators.min(1),
      Validators.max(CANTIDAD_MAXIMA),
      Validators.pattern(/^\d+$/),
    ]);
  }

  private controlDeImporte(valor: number | null) {
    return this.fb.control<number | null>(valor, [
      Validators.required,
      Validators.max(IMPORTE_MAXIMO),
      maxDecimales(2),
    ]);
  }

  private fuenteDe(linea: LineaFacturaForm): FuenteReferencia<ItemFactura> {
    let fuente = this.fuentes.get(linea);
    if (!fuente) {
      fuente = fuenteItems(this.api, {
        asociacion: () => this.asociacion(),
        proveedorId: this.idProveedor,
        tipo: () => (this.asociacion() === 'ORDEN' ? (this.orden()?.tipo ?? 'BIEN') : 'SERVICIO'),
        items: () => this.items(),
        enLaFactura: (clave) =>
          this.form.controls.lineasFactura.controls.some(
            (l) => l !== linea && l.controls.clave.value === clave,
          ),
      });
      this.fuentes.set(linea, fuente);
    }
    return fuente;
  }

  private superaCantidad({ item, control }: VistaLineaFactura): boolean {
    const unidades = control.controls.cantidad.value;
    return item !== null && item.maximo !== null && unidades !== null && unidades > item.maximo;
  }

  private vistaDeFactura(control: LineaFacturaForm): VistaLineaFactura {
    const { clave, cantidad: unidades, precioUnitario } = control.getRawValue();
    const item = this.itemDe(clave);
    const superaPrecio =
      item !== null &&
      item.precioMaximo !== null &&
      precioUnitario !== null &&
      enCentavos(precioUnitario) > enCentavos(item.precioMaximo);
    const vista: VistaLineaFactura = {
      control,
      fuente: this.fuenteDe(control),
      item,
      fija: this.items().some((i) => i.clave === clave),
      desvio: desvioDe(precioUnitario, item?.precioOrden ?? null),
      superaPrecio,
      subtotal: subtotalDeLinea(unidades, precioUnitario),
      avisos: [],
      errores: {
        clave: this.errorDeClave(control),
        cantidad: this.errorDeLinea(control.controls.cantidad),
        precioUnitario: this.errorDeLinea(control.controls.precioUnitario),
      },
    };
    if (item && this.superaCantidad(vista)) {
      vista.avisos.push(
        item.lineaOrdenId === null
          ? 'Supera la tolerancia de cantidad: la variante no figura en la orden.'
          : `Supera la tolerancia de cantidad: la orden admite hasta ${item.maximo!.toLocaleString('es-AR')}.`,
      );
    }
    if (item && superaPrecio) {
      vista.avisos.push(
        `Supera la tolerancia de precio: la orden admite hasta ${formatearArs(item.precioMaximo!)}.`,
      );
    }
    return vista;
  }

  private errorDeClave(linea: LineaFacturaForm): string | null {
    const { clave } = linea.controls;
    const servidor = clave.errors?.['servidor'] as string | undefined;
    if (servidor) return textoDeError(servidor);
    return clave.errors && (clave.touched || this.enviado())
      ? 'Seleccionar una variante o quitar la línea.'
      : null;
  }

  private controlesDeFactura(): Control[] {
    const vistas = this.vistasFactura().filter((v) => v.item !== null);
    if (!vistas.length) return [];
    const controles: Control[] = [];
    const conforme = (titulo: string, texto: string): Control => ({
      icono: 'check-circulo',
      tono: 'exito',
      titulo,
      texto,
    });
    const atencion = (titulo: string, texto: string): Control => ({
      icono: 'alerta',
      tono: 'adv',
      titulo,
      texto,
    });
    const lineas = (n: number) => cantidad(n, 'línea', 'líneas');
    const superadas = this.superadas();

    if (this.asociacion() === 'ORDEN') {
      controles.push(
        superadas.cantidades
          ? atencion(
              'Cantidades:',
              `${lineas(superadas.cantidades)} por encima de la tolerancia de cantidad.`,
            )
          : conforme('Cantidades:', 'dentro de lo que admite la orden.'),
      );
    } else if (this.asociacion() === 'REMITOS') {
      const diferencias = vistas.map(
        (v) => (v.control.controls.cantidad.value ?? 0) - v.item!.pendiente,
      );
      const deMas = diferencias.filter((d) => d > 0).length;
      controles.push(
        deMas
          ? atencion(
              'Cantidades:',
              `${lineas(deMas)} por encima de lo que declaran los remitos. La factura quedará observada hasta resolver la diferencia.`,
            )
          : diferencias.some((d) => d < 0)
            ? atencion(
                'Cantidades:',
                'menores que las de los remitos. La factura quedará pendiente hasta recibir la que cubra la diferencia.',
              )
            : conforme('Cantidades:', 'iguales a las de los remitos.'),
      );
    }
    if (vistas.some((v) => v.item!.precioMaximo !== null)) {
      controles.push(
        superadas.precios
          ? atencion(
              'Precios:',
              `${lineas(superadas.precios)} por encima de la tolerancia de precio.`,
            )
          : conforme('Precios:', 'dentro de la tolerancia de la orden.'),
      );
    }
    const total = this.contraOrden();
    if (total?.desvio != null) {
      const texto = `${textoDeDesvio(total.desvio)}; la tolerancia es ${total.tolerancia.toLocaleString('es-AR')} %.`;
      controles.push(
        total.supera
          ? atencion('Total contra la orden:', texto)
          : conforme('Total contra la orden:', texto),
      );
    }
    const plan = this.plan();
    const { fechaEmision } = this.valores();
    if (plan && fechaEmision && this.total() > 0) {
      const espera =
        this.asociacion() === 'ORDEN' && this.orden()?.tipo === 'BIEN'
          ? 'La factura queda pendiente hasta que llegue el remito de su mercadería. '
          : '';
      controles.push({
        icono: 'info',
        tono: 'neutro',
        titulo: null,
        texto: `${espera}Al imputarse genera ${textoDeCuotas(cuotasDe(this.total(), plan, fechaEmision))}.`,
      });
    }
    return controles;
  }

  // --- Nota de crédito ------------------------------------------------------------------------------------------------
  /** Abre el alta como nota de crédito de una factura, con su proveedor y sus líneas propuestas. */
  private abrirNota(facturaId: number): void {
    this.tipo.set('NOTA_CREDITO');
    this.tipoElegido.set('NOTA_CREDITO');
    this.cargarFactura(facturaId);
  }

  protected cargarFactura(id: number): void {
    this.pidiendoFactura?.unsubscribe();
    this.errorFactura.set(null);
    this.factura.set(null);
    this.quitarLineas();
    this.pidiendoFactura = this.api
      .obtener(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (factura) => {
          if (factura.tipo !== 'FACTURA' || factura.estado === 'ANULADO') {
            this.errorFactura.set(textoDeError('COMPROBANTE_PROVEEDOR_FACTURA_NO_ACREDITABLE'));
            return;
          }
          if (this.proveedor()?.id !== factura.proveedorId) {
            this.proveedor.set({
              id: factura.proveedorId,
              razonSocial: factura.proveedor,
              cuit: factura.cuitProveedor,
            });
            this.form.controls.proveedorId.setValue(factura.proveedorId);
          }
          this.factura.set(factura);
          this.form.controls.letra.setValue(factura.letra);
          if (this.form.controls.facturaId.value !== factura.id) {
            this.form.controls.facturaId.setValue(factura.id);
          }
          const propuestas = lineasPropuestas(factura);
          for (const propuesta of propuestas) {
            this.form.controls.lineasNota.push(this.crearLineaDeNota(propuesta));
          }
          if (!propuestas.length) this.agregarLinea();
        },
        error: (error: unknown) => this.errorFactura.set(textoDeError(codigoDe(error))),
      });
  }

  private crearLineaDeNota(
    valores: {
      lineaFacturaId?: number;
      concepto?: string;
      cantidad?: number;
      precioUnitario?: number;
    } = {},
  ): LineaNotaForm {
    const linea: LineaNotaForm = this.fb.group({
      lineaFacturaId: this.fb.control<number | null>(
        valores.lineaFacturaId ?? null,
        Validators.required,
      ),
      concepto: this.fb.control(valores.concepto ?? CONCEPTO_UNIDADES),
      cantidad: this.controlDeCantidad(valores.cantidad ?? null),
      precioUnitario: this.controlDeImporte(valores.precioUnitario ?? null),
      importe: this.controlDeImporte(null),
    });
    linea.controls.importe.disable();
    return linea;
  }

  protected elegirLineaDeFactura(evento: {
    linea: LineaNotaForm;
    acreditada: LineaComprobanteDto;
  }): void {
    const { concepto, precioUnitario } = evento.linea.controls;
    precioUnitario.setValue(evento.acreditada.precioUnitario);
    // Una incidencia corresponde a la línea de factura anterior
    if (incidenciaDeConcepto(concepto.value) !== null) concepto.setValue(CONCEPTO_UNIDADES);
  }

  /** Un ajuste de importe no tiene cantidad ni precio; una incidencia acredita sus unidades. */
  protected cambiarConcepto(linea: LineaNotaForm): void {
    const { concepto, cantidad: unidades, precioUnitario, importe } = linea.controls;
    const porImporte = concepto.value === CONCEPTO_IMPORTE;
    for (const control of [unidades, precioUnitario]) {
      if (porImporte) control.disable();
      else control.enable();
    }
    if (porImporte) importe.enable();
    else importe.disable();
    const lineaRecepcionId = incidenciaDeConcepto(concepto.value);
    const incidencia = this.factura()?.incidenciasPorAcreditar.find(
      (i) => i.lineaRecepcionId === lineaRecepcionId,
    );
    if (incidencia) unidades.setValue(incidencia.unidades);
  }

  private vistaDeNota(control: LineaNotaForm): VistaLineaNota {
    const factura = this.factura();
    const { lineaFacturaId, concepto, ...valores } = control.getRawValue();
    const linea = factura?.lineas.find((l) => l.id === lineaFacturaId) ?? null;
    const otras = this.form.controls.lineasNota.controls.filter((l) => l !== control);
    const incidencias =
      factura?.incidenciasPorAcreditar.filter((i) => i.lineaFacturaId === lineaFacturaId) ?? [];
    const incidencia = incidencias.find(
      (i) => conceptoDeIncidencia(i.lineaRecepcionId) === concepto,
    );
    const enOtras = otras
      .filter(
        (l) =>
          l.controls.lineaFacturaId.value === lineaFacturaId &&
          l.controls.concepto.value !== CONCEPTO_IMPORTE,
      )
      .reduce((suma, l) => suma + (l.controls.cantidad.value ?? 0), 0);
    const admite = linea ? Math.max(linea.cantidad - linea.cantidadAcreditada - enOtras, 0) : null;

    let regla: string | null = null;
    if (incidencia && (valores.cantidad ?? 0) > incidencia.unidades) {
      regla = `La incidencia es por ${cantidad(incidencia.unidades, 'unidad', 'unidades')}.`;
    } else if (admite !== null && (valores.cantidad ?? 0) > admite) {
      regla =
        admite === 0
          ? 'La línea ya está acreditada.'
          : `Quedan ${admite.toLocaleString('es-AR')} por acreditar.`;
    }
    const { lineaFacturaId: controlDeLinea, cantidad: unidades } = control.controls;
    const servidor = control.controls.concepto.errors?.['servidor'] as string | undefined;
    const porImporte = concepto === CONCEPTO_IMPORTE;
    return {
      control,
      linea,
      conceptos: [
        { valor: CONCEPTO_UNIDADES, texto: 'Unidades facturadas de más', ocupado: false },
        { valor: CONCEPTO_IMPORTE, texto: 'Ajuste de importe', ocupado: false },
        ...incidencias.map((i) => ({
          valor: conceptoDeIncidencia(i.lineaRecepcionId),
          texto: `Incidencia del remito ${i.numeroRemito}`,
          ocupado: otras.some(
            (l) => l.controls.concepto.value === conceptoDeIncidencia(i.lineaRecepcionId),
          ),
        })),
      ],
      subtotal: porImporte
        ? valores.importe
        : subtotalDeLinea(valores.cantidad, valores.precioUnitario),
      nota: servidor
        ? textoDeError(servidor)
        : incidencia
          ? 'Acredita la mercadería de una incidencia resuelta con nota de crédito. No cambia la imputación de la factura.'
          : linea
            ? `Facturadas ${linea.cantidad.toLocaleString('es-AR')} a ${formatearArs(linea.precioUnitario)}; acreditadas ${linea.cantidadAcreditada.toLocaleString('es-AR')}.`
            : null,
      errores: {
        lineaFacturaId:
          controlDeLinea.errors && (controlDeLinea.touched || this.enviado())
            ? controlDeLinea.errors['servidor']
              ? textoDeError(controlDeLinea.errors['servidor'] as string)
              : 'Seleccionar una línea de la factura o quitar la línea.'
            : null,
        cantidad: this.errorDeLinea(unidades, regla),
        precioUnitario: this.errorDeLinea(control.controls.precioUnitario),
        importe: this.errorDeLinea(
          control.controls.importe,
          porImporte && valores.importe === 0 ? 'Debe ser mayor que 0.' : null,
        ),
      },
    };
  }

  private controlesDeNota(): Control[] {
    const factura = this.factura();
    if (!factura) return [];
    const controles: Control[] = [
      {
        icono: 'info',
        tono: 'neutro',
        titulo: null,
        texto: `La factura ${factura.denominacion} admite notas de crédito por hasta ${formatearArs(factura.importeAcreditable)}.`,
      },
    ];
    if (this.total() > 0) {
      controles.push({
        icono: 'info',
        tono: 'neutro',
        titulo: null,
        texto: `Al registrarla suma ${formatearArs(this.total())} al saldo a favor del proveedor.`,
      });
    }
    return controles;
  }

  // --- Datos fiscales ---------------------------------------------------------------------------------------------------
  /** Completa el número fiscal con los ceros a la izquierda al salir del campo: `3` → `0003`. */
  protected completar(campo: 'puntoVenta' | 'numero'): void {
    const control = this.form.controls[campo];
    const valor = control.value.trim();
    if (!/^\d+$/.test(valor)) return;
    const cifras = campo === 'puntoVenta' ? CIFRAS_PUNTO_VENTA : CIFRAS_NUMERO;
    const completo = String(Number(valor)).padStart(cifras, '0');
    if (completo !== control.value) control.setValue(completo);
  }

  protected elegirArchivo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    // Permite volver a elegir el mismo archivo
    entrada.value = '';
    if (!archivo) return;
    const error = errorDeDocumento(archivo);
    this.errorArchivo.set(error);
    if (!error) this.archivo.set(archivo);
  }

  // --- Registro ---------------------------------------------------------------------------------------------------------
  protected etiquetaRegistrar(): string {
    if (this.esNota()) return 'Registrar nota de crédito';
    return this.tituloTolerancia() && this.puedeAprobar()
      ? 'Registrar con aprobación'
      : 'Registrar factura';
  }

  protected registrar(): void {
    this.enviado.set(true);
    this.errorAccion.set(null);
    if (this.guardando()) return;
    if (this.estado().some((s) => (s.errores ?? 0) > 0)) {
      this.form.markAllAsTouched();
      this.ficha()?.enfocarPrimerError();
      return;
    }
    // Sin el permiso, el aviso explica por qué la factura no se registra
    if (this.tituloTolerancia() && !this.puedeAprobar()) {
      this.mostrarAvisoTolerancia();
      return;
    }

    const archivo = this.archivo();
    this.guardando.set(true);
    (this.esNota() ? this.registrarNota() : this.registrarFactura())
      .pipe(
        // El archivo se adjunta al comprobante ya guardado: si falla, el comprobante queda registrado
        switchMap((comprobante) =>
          archivo
            ? this.api.adjuntar(comprobante.id, archivo).pipe(
                map(() => ({ comprobante, errorAdjunto: null })),
                catchError((error: unknown) => of({ comprobante, errorAdjunto: codigoDe(error) })),
              )
            : of({ comprobante, errorAdjunto: null }),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ comprobante, errorAdjunto }) => {
          const registrado = this.esNota() ? 'Nota de crédito registrada' : 'Factura registrada';
          if (errorAdjunto === null) this.toasts.exito(`${registrado}.`);
          else {
            this.toasts.error(
              `${registrado} sin el comprobante escaneado. ${textoDeError(errorAdjunto)} Puede adjuntarse desde la ficha.`,
            );
          }
          void this.router.navigate(['/compras/facturas', comprobante.id, 'ver']);
        },
        error: (error: unknown) => {
          this.guardando.set(false);
          this.mostrarRechazo(error);
        },
      });
  }

  /** Datos que se copian del comprobante recibido. Los controles ya los validaron. */
  private datosFiscales() {
    const v = this.form.getRawValue();
    return {
      puntoVenta: Number(v.puntoVenta),
      numero: Number(v.numero),
      fechaEmision: v.fechaEmision,
      cae: v.cae.trim() || null,
      fechaVencimientoCae: v.fechaVencimientoCae || null,
      importeNeto: v.importeNeto as number,
      importeIva: v.importeIva as number,
      importeExento: v.importeExento as number,
      importePercepciones: v.importePercepciones as number,
      importeTotal: this.total(),
    };
  }

  private registrarFactura() {
    const v = this.form.getRawValue();
    return this.api.registrarFactura({
      proveedorId: v.proveedorId as number,
      letra: v.letra as Letra,
      ...this.datosFiscales(),
      ordenId: this.asociacion() === 'ORDEN' ? v.ordenId : null,
      recepcionIds: this.asociacion() === 'REMITOS' ? v.recepcionIds : [],
      condicionPagoId: this.eligeCondicion() ? v.condicionPagoId : null,
      lineas: v.lineasFactura.map((l) => {
        const item = this.itemDe(l.clave)!;
        return {
          lineaOrdenId: item.lineaOrdenId,
          varianteId: item.variante.varianteId,
          cantidad: l.cantidad as number,
          precioUnitario: l.precioUnitario as number,
        };
      }),
      motivoAprobacion: this.tituloTolerancia() ? v.motivoAprobacion.trim() : null,
    });
  }

  private registrarNota() {
    const v = this.form.getRawValue();
    return this.api.registrarNota({
      facturaId: v.facturaId as number,
      ...this.datosFiscales(),
      lineas: v.lineasNota.map((l) => {
        const porImporte = l.concepto === CONCEPTO_IMPORTE;
        return {
          lineaFacturaId: l.lineaFacturaId as number,
          cantidad: porImporte ? 0 : (l.cantidad as number),
          precioUnitario: porImporte ? 0 : (l.precioUnitario as number),
          importe: porImporte ? l.importe : null,
          lineaRecepcionId: incidenciaDeConcepto(l.concepto),
        };
      }),
    });
  }

  /**
   * Muestra por qué la API no registró el comprobante. Si otro documento consumió parte de la orden mientras se cargaba
   * este, el error trae el máximo actual de cada línea: se actualiza y el aviso de la tolerancia lo informa.
   */
  private mostrarRechazo(error: unknown): void {
    const excesos = error instanceof ApiError ? (error.excesos ?? []) : [];
    if (excesos.length > 0) {
      for (const { campo, maximo } of excesos) this.actualizarMaximo(campo, maximo);
      this.mostrarAvisoTolerancia();
      return;
    }
    const campos: Record<string, string> = {};
    for (const [campo, code] of Object.entries((error instanceof ApiError && error.campos) || {})) {
      campos[this.controlDe(campo)] = code;
    }
    if (applyServerErrors(this.form, { campos })) this.ficha()?.enfocarPrimerError();
    else this.errorAccion.set(textoDeError(codigoDe(error)));
  }

  /** Control del formulario que corresponde a un campo del error. */
  private controlDe(campo: string): string {
    // `recepcionIds.0` corresponde al selector de remitos, que es un solo control
    if (campo.startsWith('recepcionIds')) return 'recepcionIds';
    // El total no es un campo: es la suma de los importes
    if (campo === 'importeTotal') return 'importeNeto';
    if (!campo.startsWith('lineas.')) return campo;
    const [, indice, nombre] = campo.split('.');
    if (this.esNota()) {
      return `lineasNota.${indice}.${nombre === 'lineaRecepcionId' ? 'concepto' : nombre}`;
    }
    const enLinea = nombre === 'varianteId' || nombre === 'lineaOrdenId' ? 'clave' : nombre;
    return `lineasFactura.${indice}.${enLinea}`;
  }

  private actualizarMaximo(campo: string, maximo: number): void {
    const proveedor = this.proveedor();
    if (!campo.startsWith('lineas.')) {
      // Cambió la tolerancia total: se vuelve a consultar
      if (proveedor) this.cargarPropuesta(proveedor.id);
      return;
    }
    const [, indice, nombre] = campo.split('.');
    const clave = this.form.controls.lineasFactura.at(Number(indice))?.controls.clave.value;
    if (!clave) return;
    const cambio: Partial<ItemFactura> =
      nombre === 'cantidad' ? { maximo } : { precioMaximo: maximo };
    this.maximosInformados.update((mapa) =>
      new Map(mapa).set(clave, { ...mapa.get(clave), ...cambio }),
    );
  }

  /** Lleva a la sección de líneas y muestra el aviso de la tolerancia superada. */
  private mostrarAvisoTolerancia(): void {
    this.ficha()?.irA('lineas');
    afterNextRender(
      () => {
        const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        this.avisoTolerancia()?.nativeElement.scrollIntoView?.({
          behavior: reducido ? 'auto' : 'smooth',
          block: 'center',
        });
      },
      { injector: this.injector },
    );
  }
}
