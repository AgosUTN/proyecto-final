import { httpResource } from '@angular/common/http';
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
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ESTADO_ORDEN_COMPRA } from '@core/estados/estados';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Respuesta } from '@shared/data-access/api.types';
import { textoDeDias } from '@shared/data-access/vencimientos';
import { bloquearEnLectura, esLectura, modoFormulario } from '@shared/forms/lectura';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from '@shared/forms/secciones';
import { applyServerErrors } from '@shared/forms/server-errors';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  FichaIncrustable,
  FuenteReferencia,
  Icono,
  InputCampo,
  ModoFormulario,
  SeccionFormularioPanel,
  SeccionesFormulario,
  FiltrosReferencia,
  SelectorReferencia,
  Sello,
  SelloFicha,
  Skeleton,
  Tabla,
  ToastService,
  Totales,
} from '@shared/ui';
import {
  CondicionPagoOpcionDto,
  CondicionPagoReferencia,
  LineaOrdenCompraDto,
  OrdenCompraDetalleDto,
  ProveedorDetalleDto,
  ProveedorReferencia,
  TipoOrdenCompra,
  VarianteElegibleDto,
} from '../data-access/models/orden-compra.dto';
import {
  CANTIDAD_MAXIMA,
  LINEAS_MAXIMAS,
  OBSERVACIONES_MAXIMAS,
  PRECIO_MAXIMO,
  accionesDe,
  cantidad,
  diaDeHoy,
  faltanteDelMinimo,
  nombreVariante,
  notaDeTotales,
  situacionDe,
  subtotalDe,
  sumarDias,
  textoDelPlan,
  totalesDe,
  cierreDeOracion,
  stockDeVariante,
  type StockDeVariante,
} from '../data-access/orden-compra';
import { OrdenesCompraApi } from '../data-access/ordenes-compra.api';
import {
  fuenteComprobantes,
  fuenteCondiciones,
  fuenteProveedores,
  fuenteRecepciones,
  fuenteVariantes,
} from '../data-access/referencias';
import { PrecargaOrden, precargaDesde } from '../data-access/sugerencias';
import { AccionesOrdenCompra } from './acciones-orden';

type LineaForm = FormGroup<{
  varianteId: FormControl<number | null>;
  cantidadSolicitada: FormControl<number | null>;
  precioUnitario: FormControl<number | null>;
}>;
type CampoLinea = keyof LineaForm['controls'];
type CampoOrden = 'proveedorId' | 'condicionPagoId' | 'observaciones' | 'lineas';

/** Línea guardada con su número, para la tabla de la ficha. */
type FilaLectura = LineaOrdenCompraDto & { numero: number };

const TEXTOS_TIPO: Record<TipoOrdenCompra, string> = { BIEN: 'Bienes', SERVICIO: 'Servicios' };

/** Precio de una línea: mayor que 0 (decisiones de implementación, ORDEN_COMPRA). */
function mayorQueCero(control: AbstractControl<number | null>): ValidationErrors | null {
  const valor = control.value;
  return typeof valor === 'number' && valor <= 0 ? { mayorQueCero: true } : null;
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

const fecha = new FechaPipe();

/**
 * Formulario único de una orden de compra (patrón «Cabecera, líneas y totales», mockups 34 a 40). En el alta, la
 * cabecera con el proveedor y la condición de pago, una fila editable por línea y el pie con los totales; al guardarse,
 * la orden queda emitida y ya no se edita. Su ficha (`:id/ver` o un modal desde «Ver») muestra la cabecera en solo
 * lectura con la condición copiada, las cantidades pedidas, recibidas, facturadas y pendientes de cada línea y, en su
 * página, las acciones que admite el estado.
 */
@Component({
  selector: 'app-orden-compra-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    SeccionesFormulario,
    SeccionFormularioPanel,
    Campo,
    InputCampo,
    InputImporte,
    FiltrosReferencia,
    SelectorReferencia,
    Tabla,
    CeldaTabla,
    Totales,
    BarraAcciones,
    Boton,
    Icono,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
    ArsPipe,
    FechaPipe,
    PorcentajePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orden-compra-form-page.html',
  styleUrl: './orden-compra-form-page.scss',
})
export default class OrdenCompraFormPage implements FichaIncrustable {
  private readonly api = inject(OrdenesCompraApi);
  private readonly acciones = inject(AccionesOrdenCompra);
  private readonly dialogo = inject(DialogoService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Parámetro `:id` de la ruta; ausente en el alta. */
  readonly id = input<string>();
  /** `lectura` en `:id/ver` (dato de la ruta); `ficha` dentro del modal de «Ver». */
  readonly modo = input<ModoFormulario, ModoFormulario | undefined>('edicion', {
    transform: modoFormulario,
  });

  /** Una orden guardada no se edita: con un id, siempre se muestra su ficha. */
  protected readonly lectura = computed(() => esLectura(this.modo()) || this.id() !== undefined);

  protected readonly lineasMaximas = LINEAS_MAXIMAS;
  protected readonly cantidadMaxima = CANTIDAD_MAXIMA;
  protected readonly observacionesMaximas = OBSERVACIONES_MAXIMAS;
  protected readonly textosTipo = TEXTOS_TIPO;

  // --- Ficha de una orden guardada -----------------------------------------------------------
  protected readonly idOrden = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  protected readonly detalle = httpResource<Respuesta<OrdenCompraDetalleDto>>(() => {
    const id = this.idOrden();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  protected readonly orden = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly noEncontrada = computed(
    () =>
      this.id() !== undefined &&
      (this.idOrden() === null || codigoDe(this.detalle.error()) === 'NO_ENCONTRADO'),
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() && !this.noEncontrada()
      ? textoDeError(codigoDe(this.detalle.error()))
      : null,
  );
  protected readonly cargando = computed(() => this.id() !== undefined && !this.orden());

  readonly fichaTitulo = computed(() => this.orden()?.numeroOrden ?? null);
  readonly fichaSello = computed<SelloFicha | null>(() => {
    const orden = this.orden();
    return orden ? ESTADO_ORDEN_COMPRA[orden.estado] : null;
  });

  /** Acciones de negocio de la ficha en su página, según el estado y lo recibido o facturado. */
  protected readonly disponibles = computed(() => {
    const orden = this.orden();
    return orden && this.modo() === 'lectura'
      ? accionesDe(orden.estado, orden.lineas)
      : { cancelar: false, cerrarConFaltante: false };
  });

  protected readonly filasLectura = computed<FilaLectura[]>(
    () => this.orden()?.lineas.map((l, i) => ({ ...l, numero: i + 1 })) ?? [],
  );
  protected readonly columnasLectura = computed<ColumnaTabla<FilaLectura>[]>(() => {
    const bienes = this.orden()?.tipo !== 'SERVICIO';
    return [
      { clave: 'numero', encabezado: 'N.º', alinear: 'fin', ancho: '56px', valor: (l) => l.numero },
      { clave: 'variante', encabezado: 'Variante', principal: true },
      { clave: 'pedida', encabezado: 'Pedida', alinear: 'fin', valor: (l) => l.cantidadSolicitada },
      ...(bienes ? [{ clave: 'recibida', encabezado: 'Recibida', alinear: 'fin' as const }] : []),
      {
        clave: 'facturada',
        encabezado: 'Facturada',
        alinear: 'fin',
        valor: (l) => l.cantidadFacturada,
      },
      { clave: 'pendiente', encabezado: 'Pendiente', alinear: 'fin' },
      {
        clave: 'precio',
        encabezado: 'Precio unitario',
        alinear: 'fin',
        secundaria: true,
        valor: (l) => formatearArs(l.precioUnitario),
      },
      { clave: 'subtotal', encabezado: 'Subtotal', alinear: 'fin' },
    ];
  });
  protected readonly claveLectura = (l: FilaLectura) => l.id;
  protected readonly descripcionLectura = (l: FilaLectura) => `la línea ${l.numero}`;
  protected readonly nombreVariante = nombreVariante;

  protected readonly resumenLectura = computed(() => {
    const orden = this.orden();
    if (!orden) return null;
    const lineas = cantidad(orden.lineas.length, 'línea', 'líneas');
    const pedidas = orden.lineas.reduce((s, l) => s + l.cantidadSolicitada, 0);
    if (orden.tipo === 'SERVICIO') return `${lineas}, ${cantidad(pedidas, 'unidad', 'unidades')}`;
    const recibidas = orden.lineas.reduce((s, l) => s + l.cantidadRecibida, 0);
    return `${lineas}; ${recibidas.toLocaleString('es-AR')} de ${cantidad(pedidas, 'unidad recibida', 'unidades recibidas')}`;
  });
  protected readonly unidadesLectura = computed(
    () => this.orden()?.lineas.reduce((s, l) => s + l.cantidadSolicitada, 0) ?? 0,
  );

  // --- Formulario --------------------------------------------------------------------------
  protected readonly form = this.fb.group({
    proveedorId: this.fb.control<number | null>(null, Validators.required),
    condicionPagoId: this.fb.control<number | null>(null, Validators.required),
    observaciones: this.fb.control('', Validators.maxLength(OBSERVACIONES_MAXIMAS)),
    lineas: this.fb.array<LineaForm>([]),
    // Solo en la ficha: los documentos que se registraron contra la orden
    recepcionIds: this.fb.control<number[]>([]),
    comprobanteIds: this.fb.control<number[]>([]),
  });
  protected get lineas() {
    return this.form.controls.lineas;
  }

  /** Cambia con cada evento del formulario (valor, estado, errores del servidor, líneas agregadas o quitadas). */
  private readonly version = toSignal(this.form.events, { initialValue: null });
  private readonly valoresLineas = computed(() => {
    this.version();
    return this.lineas.getRawValue();
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);
  /** Descarga del PDF en curso: el botón queda deshabilitado hasta terminar. */
  protected readonly descargando = signal(false);

  private readonly SECCIONES: SeccionCampos<CampoOrden>[] = [
    { id: 'orden', etiqueta: 'Orden', campos: ['proveedorId', 'condicionPagoId', 'observaciones'] },
    { id: 'lineas', etiqueta: 'Líneas', campos: [], contar: () => this.erroresDeLineas() },
  ];
  protected readonly estado = estadoSecciones(this.form, this.SECCIONES, this.enviado, () => ({
    lineas: this.lectura() ? (this.orden()?.lineas.length ?? null) : this.valoresLineas().length,
  }));
  private readonly ficha = viewChild(SeccionesFormulario);
  private readonly avisoMinimo = viewChild<ElementRef<HTMLElement>>('avisoMinimo');

  // --- Proveedor ---------------------------------------------------------------------------
  protected readonly fuenteProveedor = fuenteProveedores(this.api);
  protected readonly fuenteRecepciones = fuenteRecepciones;
  protected readonly fuenteComprobantes = fuenteComprobantes;
  /** Proveedor de las líneas cargadas: el último elegido y confirmado. */
  protected readonly proveedor = signal<ProveedorReferencia | null>(null);
  /** Plazo de entrega, monto mínimo, tasa de mora y condición habitual del proveedor elegido. */
  protected readonly datosProveedor = signal<ProveedorDetalleDto | null>(null);
  protected readonly errorProveedor = signal<string | null>(null);
  protected readonly proveedorActual = computed<ProveedorReferencia | null>(() => {
    const orden = this.orden();
    return orden
      ? { id: orden.proveedorId, razonSocial: orden.proveedor, cuit: orden.cuitProveedor }
      : this.proveedor();
  });
  /** Líneas que precargó la sugerencia de reposición; `null` en un alta sin precarga. */
  protected readonly lineasPrecargadas = signal<number | null>(null);

  protected readonly hoy = diaDeHoy();
  protected readonly entregaEstimada = computed(() => {
    const datos = this.datosProveedor();
    return datos ? sumarDias(this.hoy, datos.plazoEntregaDias) : null;
  });
  protected readonly ayudaProveedor = computed(() => {
    const datos = this.datosProveedor();
    if (!datos) {
      return this.proveedor()
        ? 'Cargando las condiciones del proveedor.'
        : 'Proveedores activos. Las líneas se habilitan al seleccionarlo.';
    }
    const entrega =
      datos.plazoEntregaDias === 0
        ? 'Entrega inmediata'
        : `Entrega en ${textoDeDias(datos.plazoEntregaDias)}`;
    const minimo =
      datos.montoMinimoCompra === 0
        ? 'sin mínimo de compra'
        : `mínimo de compra ${formatearArs(datos.montoMinimoCompra)}`;
    return `CUIT ${formatearCuit(datos.cuit)}. ${entrega}; ${minimo}.`;
  });

  // --- Condición de pago -------------------------------------------------------------------
  protected readonly fuenteCondicion = fuenteCondiciones(this.api);
  private readonly idCondicion = toSignal(this.form.controls.condicionPagoId.valueChanges, {
    initialValue: null,
  });
  /** Plan de cuotas de la condición elegida, para mostrar sus vencimientos. */
  private readonly condicionElegida = httpResource<Respuesta<CondicionPagoOpcionDto>>(() => {
    const id = this.idCondicion();
    return id && !this.lectura() ? this.api.condicionUrl(id) : undefined;
  });
  private readonly planElegido = computed(() => {
    const id = this.idCondicion();
    const datos = this.condicionElegida.hasValue() ? this.condicionElegida.value().datos : null;
    return datos && datos.id === id ? datos : null;
  });
  protected readonly condicionActual = computed<CondicionPagoReferencia | null>(() => {
    const orden = this.orden();
    if (orden) return { id: orden.condicionPagoId, nombre: orden.condicionPago };
    return this.datosProveedor()?.condicionPagoHabitual ?? null;
  });
  protected readonly ayudaCondicion = computed(() => {
    const plan = this.planElegido();
    if (!plan) return 'Se precarga con la condición habitual del proveedor.';
    const habitual = this.datosProveedor()?.condicionPagoHabitual?.id === plan.id;
    return `${habitual ? 'Habitual del proveedor. ' : ''}${textoDelPlan(plan)}.`;
  });
  protected readonly planLectura = computed(() => {
    const orden = this.orden();
    return orden ? textoDelPlan(orden) : '';
  });

  // --- Líneas ------------------------------------------------------------------------------
  /** Variantes elegidas, por id: su tipo define el de la orden y su costo precarga el precio. */
  private readonly variantes = signal<ReadonlyMap<number, VarianteElegibleDto>>(new Map());
  private readonly fuentes = new WeakMap<LineaForm, FuenteReferencia<VarianteElegibleDto>>();
  /** Filtro «Solo bajo el stock mínimo» de la lista completa de variantes, común a todas las líneas. */
  protected readonly soloBajoMinimo = signal(false);

  /** Tipo de la orden: el de las variantes elegidas (una orden no mezcla bienes y servicios). */
  protected readonly tipo = computed<TipoOrdenCompra | null>(() => {
    const orden = this.orden();
    if (orden) return orden.tipo;
    return this.tipoDeLineas(this.valoresLineas().map((l) => l.varianteId));
  });

  protected readonly totales = computed(() => totalesDe(this.valoresLineas()));
  protected readonly minimo = computed(() => this.datosProveedor()?.montoMinimoCompra ?? 0);
  protected readonly faltante = computed(() =>
    faltanteDelMinimo(this.totales().total, this.minimo()),
  );
  /** El aviso del mínimo se muestra en cuanto las líneas suman algo, o al intentar emitir la orden. */
  protected readonly avisoDelMinimo = computed(() => {
    const faltante = this.faltante();
    if (faltante === 0 || !(this.totales().total > 0 || this.enviado())) return null;
    return `No alcanza el mínimo de compra del proveedor de ${formatearArs(this.minimo())}. Faltan ${formatearArs(faltante)}.`;
  });
  protected readonly notaTotales = computed(() =>
    notaDeTotales(this.totales().total, this.planElegido()?.cantidadCuotas ?? null, this.minimo()),
  );
  protected readonly resumenLineas = computed(() => {
    const n = this.valoresLineas().length;
    if (n === 0) return null;
    return `${cantidad(n, 'línea', 'líneas')}, ${cantidad(this.totales().unidades, 'unidad', 'unidades')}`;
  });
  /** Error de las líneas en conjunto: sin líneas, o el monto que rechazó la API. */
  protected readonly errorLineas = computed(() => {
    this.version();
    const servidor = this.lineas.errors?.['servidor'] as string | undefined;
    if (servidor) return textoDeError(servidor);
    return this.enviado() && this.lineas.length === 0
      ? 'La orden requiere al menos una línea.'
      : null;
  });

  constructor() {
    // La sugerencia de reposición precarga el alta por el estado de la navegación (CUU5.1)
    const precarga = precargaDesde(this.router.currentNavigation()?.extras.state);
    if (precarga) this.aplicarPrecarga(precarga);
    bloquearEnLectura(this.form, this.lectura);
    nombrarMiga(() => (this.modo() === 'lectura' ? this.fichaTitulo() : null));
    effect(() => {
      const orden = this.orden();
      if (!orden) return;
      untracked(() =>
        this.form.reset({
          proveedorId: orden.proveedorId,
          condicionPagoId: orden.condicionPagoId,
          observaciones: orden.observaciones ?? '',
          recepcionIds: orden.recepciones.map((r) => r.id),
          comprobanteIds: orden.comprobantes.map((c) => c.id),
        }),
      );
    });
  }

  // --- Títulos -----------------------------------------------------------------------------
  protected titulo(): string {
    const orden = this.orden();
    if (this.lectura()) return orden ? `Orden de compra ${orden.numeroOrden}` : 'Orden de compra';
    return 'Nueva orden de compra';
  }

  protected bajada(): string | null {
    if (!this.lectura()) {
      return 'Se numera al emitirla y queda enviada al proveedor. Desde entonces no se modifica y solo puede cancelarse mientras no tenga remitos ni facturas.';
    }
    const orden = this.orden();
    if (!orden) return null;
    const cierre =
      orden.estado === 'COMPLETADA_CON_FALTANTE' && orden.fechaCierre
        ? ` Se cerró el ${fecha.transform(orden.fechaCierre)}.`
        : '';
    return `${cierreDeOracion(orden.proveedor)} Emitida el ${fecha.transform(orden.fechaEmision)}. ${situacionDe(orden.estado, orden.lineas)}${cierre}`;
  }

  // --- Errores -----------------------------------------------------------------------------
  protected errorDe(campo: Exclude<CampoOrden, 'lineas'>): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    return textoDeValidacion(control.errors);
  }

  protected errorDeLinea(linea: LineaForm, campo: CampoLinea): string | null {
    const control = linea.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    const errores = control.errors;
    if (!errores) return null;
    if (errores['servidor']) return textoDeError(errores['servidor'] as string);
    if (campo === 'varianteId' && errores['required']) {
      return 'Seleccionar una variante o quitar la línea.';
    }
    if (errores['mayorQueCero'] || (campo === 'cantidadSolicitada' && errores['min'])) {
      return 'Debe ser mayor que 0.';
    }
    if (campo === 'cantidadSolicitada' && errores['pattern']) return 'Debe ser un número entero.';
    return textoDeValidacion(errores);
  }

  /** Controles de las líneas con error, más el error de las líneas en conjunto. */
  private erroresDeLineas(): number {
    const porCampo = this.lineas.controls.reduce(
      (suma, linea) =>
        suma + Object.values(linea.controls).filter((c) => c.enabled && c.invalid).length,
      0,
    );
    return porCampo + (this.errorLineas() ? 1 : 0);
  }

  protected aviso(): string | null {
    return avisoDeErrores(this.estado());
  }

  // --- Proveedor ---------------------------------------------------------------------------
  /**
   * Elige el proveedor. Si cambia con líneas cargadas, pide confirmación y las vacía, porque las variantes elegibles
   * dependen del proveedor (RNS-OC-10): las líneas nunca pasan al proveedor nuevo. Si la persona cancela, el campo vuelve
   * al proveedor anterior.
   */
  protected elegirProveedor(elegido: ProveedorReferencia): void {
    const anterior = this.proveedor();
    if (anterior?.id === elegido.id) return;
    const cargadas = this.valoresLineas().filter((l) => l.varianteId !== null).length;
    if (!anterior || cargadas === 0) {
      this.aplicarProveedor(elegido);
      return;
    }
    this.dialogo
      .confirmar({
        titulo: 'Cambiar el proveedor',
        mensaje:
          'Las variantes de una orden dependen de su proveedor. Al reemplazar a ' +
          `${anterior.razonSocial} por ${elegido.razonSocial} se ` +
          `${cargadas === 1 ? 'quita la línea cargada' : `quitan las ${cargadas} líneas cargadas`}.`,
        accion: 'Cambiar proveedor',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirma) => {
        if (confirma) this.aplicarProveedor(elegido);
        else this.form.controls.proveedorId.setValue(anterior.id);
      });
  }

  private aplicarProveedor(elegido: ProveedorReferencia): void {
    const habitualAnterior = this.datosProveedor()?.condicionPagoHabitual?.id ?? null;
    this.proveedor.set(elegido);
    this.datosProveedor.set(null);
    this.variantes.set(new Map());
    this.lineas.clear();
    this.agregarLinea();
    this.cargarProveedor(elegido.id, habitualAnterior);
  }

  /**
   * Carga las condiciones del proveedor y precarga su condición de pago habitual, salvo que se haya elegido otra
   * distinta de la habitual del proveedor anterior.
   */
  protected cargarProveedor(id: number, habitualAnterior: number | null = null): void {
    this.errorProveedor.set(null);
    this.api
      .obtenerProveedor(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (datos) => {
          if (this.proveedor()?.id !== datos.id) return;
          this.datosProveedor.set(datos);
          const condicion = this.form.controls.condicionPagoId;
          if (condicion.value === null || condicion.value === habitualAnterior) {
            condicion.setValue(datos.condicionPagoHabitual?.id ?? null);
          }
        },
        error: (error: unknown) => this.errorProveedor.set(textoDeError(codigoDe(error))),
      });
  }

  // --- Líneas ------------------------------------------------------------------------------
  protected agregarLinea(): void {
    if (this.lineas.length >= LINEAS_MAXIMAS) return;
    this.lineas.push(
      this.fb.group({
        varianteId: this.fb.control<number | null>(null, Validators.required),
        cantidadSolicitada: this.fb.control<number | null>(null, [
          Validators.required,
          Validators.min(1),
          Validators.max(CANTIDAD_MAXIMA),
          Validators.pattern(/^\d+$/),
        ]),
        precioUnitario: this.fb.control<number | null>(null, [
          Validators.required,
          mayorQueCero,
          Validators.max(PRECIO_MAXIMO),
          maxDecimales(2),
        ]),
      }),
    );
  }

  protected quitarLinea(indice: number): void {
    this.lineas.removeAt(indice);
  }

  /** Precarga el precio con el costo vigente del producto, que puede cambiarse. */
  protected elegirVariante(linea: LineaForm, variante: VarianteElegibleDto): void {
    this.variantes.update((mapa) => new Map(mapa).set(variante.varianteId, variante));
    if (variante.costoVigente !== null)
      linea.controls.precioUnitario.setValue(variante.costoVigente);
  }

  /** Variante elegida en la línea, para que su selector muestre el nombre de una variante precargada. */
  protected varianteActual(linea: LineaForm): VarianteElegibleDto | null {
    const id = linea.controls.varianteId.value;
    return id === null ? null : (this.variantes().get(id) ?? null);
  }

  /** Stock de la variante elegida en la línea; `null` sin variante o con un servicio. */
  protected stockDe(linea: LineaForm): StockDeVariante | null {
    const id = linea.controls.varianteId.value;
    const variante = id === null ? undefined : this.variantes().get(id);
    return variante ? stockDeVariante(variante) : null;
  }

  /** Tipo que busca la línea: el de las demás líneas. El filtro del stock mínimo no se ofrece para servicios. */
  protected tipoBuscado(linea: LineaForm): TipoOrdenCompra | null {
    return this.tipoDeLineas(this.otrasVariantes(linea));
  }

  protected filtrarBajoMinimo(evento: Event): void {
    this.soloBajoMinimo.set((evento.target as HTMLInputElement).checked);
  }

  protected subtotal(indice: number): number | null {
    const valores = this.valoresLineas()[indice];
    return valores ? subtotalDe(valores) : null;
  }

  private tipoDeLineas(ids: readonly (number | null)[]): TipoOrdenCompra | null {
    const variantes = this.variantes();
    for (const id of ids) {
      const tipo = id === null ? undefined : variantes.get(id)?.tipo;
      if (tipo) return tipo;
    }
    return null;
  }

  /** Variantes de las demás líneas: definen el tipo que se busca y no se pueden volver a elegir. */
  private otrasVariantes(linea: LineaForm): (number | null)[] {
    return this.lineas.controls.filter((l) => l !== linea).map((l) => l.controls.varianteId.value);
  }

  /** Fuente del selector de variante de cada línea, creada una sola vez por línea. */
  protected fuenteDe(linea: LineaForm): FuenteReferencia<VarianteElegibleDto> {
    let fuente = this.fuentes.get(linea);
    if (!fuente) {
      fuente = fuenteVariantes(this.api, {
        proveedorId: () => this.proveedor()?.id ?? null,
        proveedor: () => this.proveedor()?.razonSocial ?? 'el proveedor',
        tipo: () => this.tipoDeLineas(this.otrasVariantes(linea)),
        enLaOrden: (id) => this.otrasVariantes(linea).includes(id),
        soloBajoMinimo: this.soloBajoMinimo,
      });
      this.fuentes.set(linea, fuente);
    }
    return fuente;
  }

  /**
   * Precarga el alta con la sugerencia de reposición: el proveedor, que trae su condición de pago habitual, y una línea
   * por variante con la cantidad elegida y el costo vigente como precio. Todo se puede cambiar antes de emitir la orden.
   */
  private aplicarPrecarga(precarga: PrecargaOrden): void {
    const { proveedor, lineas } = precarga;
    this.proveedor.set(proveedor);
    this.form.controls.proveedorId.setValue(proveedor.id);
    this.variantes.set(new Map(lineas.map((l) => [l.variante.varianteId, l.variante])));
    this.lineas.clear();
    for (const { variante, cantidad } of lineas) {
      this.agregarLinea();
      this.lineas.at(this.lineas.length - 1).setValue({
        varianteId: variante.varianteId,
        cantidadSolicitada: cantidad,
        precioUnitario: variante.costoVigente,
      });
    }
    this.lineasPrecargadas.set(lineas.length);
    this.cargarProveedor(proveedor.id);
  }

  // --- Emisión -----------------------------------------------------------------------------
  protected emitir(): void {
    this.enviado.set(true);
    this.errorAccion.set(null);
    if (this.guardando()) return;
    if (this.form.invalid || this.lineas.length === 0) {
      this.form.markAllAsTouched();
      this.ficha()?.enfocarPrimerError();
      return;
    }
    // RNS-OC-09: la API rechaza un total menor que el mínimo del proveedor; se muestra antes de enviarla
    if (this.faltante() > 0) {
      this.mostrarAvisoMinimo();
      return;
    }

    const valores = this.form.getRawValue();
    this.guardando.set(true);
    this.api
      .emitir({
        proveedorId: valores.proveedorId as number,
        condicionPagoId: valores.condicionPagoId as number,
        observaciones: valores.observaciones.trim() || null,
        lineas: valores.lineas.map((l) => ({
          varianteId: l.varianteId as number,
          cantidadSolicitada: l.cantidadSolicitada as number,
          precioUnitario: l.precioUnitario as number,
        })),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (orden) => {
          this.toasts.exito('Orden emitida.');
          void this.router.navigate(['/compras/ordenes', orden.id, 'ver']);
        },
        error: (error: unknown) => {
          this.guardando.set(false);
          if (applyServerErrors(this.form, error)) this.ficha()?.enfocarPrimerError();
          else this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  /** Lleva a la sección de líneas y muestra el aviso del monto mínimo. */
  private mostrarAvisoMinimo(): void {
    this.ficha()?.irA('lineas');
    afterNextRender(
      () => {
        const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        this.avisoMinimo()?.nativeElement.scrollIntoView?.({
          behavior: reducido ? 'auto' : 'smooth',
          block: 'center',
        });
      },
      { injector: this.injector },
    );
  }

  // --- Acciones de la ficha ----------------------------------------------------------------
  /** Descarga el PDF de la orden, que refleja su estado al pedirlo. */
  protected descargarPdf(): void {
    const orden = this.orden();
    if (!orden || this.descargando()) return;
    this.errorAccion.set(null);
    this.descargando.set(true);
    this.acciones
      .descargarPdf(orden)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.descargando.set(false),
        error: (error: unknown) => {
          this.descargando.set(false);
          this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  protected cancelar(): void {
    const orden = this.orden();
    if (!orden) return;
    this.errorAccion.set(null);
    this.acciones
      .cancelar(orden)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toasts.exito('Orden cancelada.');
          this.detalle.reload();
        },
        error: (error: unknown) => {
          this.errorAccion.set(textoDeError(codigoDe(error)));
          this.detalle.reload();
        },
      });
  }

  protected cerrarConFaltante(): void {
    const orden = this.orden();
    if (!orden) return;
    this.errorAccion.set(null);
    this.acciones
      .cerrarConFaltante(orden)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toasts.exito('Orden cerrada con faltante.');
          this.detalle.reload();
        },
        error: (error: unknown) => {
          this.errorAccion.set(textoDeError(codigoDe(error)));
          this.detalle.reload();
        },
      });
  }
}
