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
import { catchError, map, of, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { ESTADO_PRODUCTO } from '@core/estados/estados';
import { diaDeHoy } from '@core/formatters/dia';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad, cierreDeOracion, nombreVariante } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { Descargas } from '@core/http/descargas';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Respuesta } from '@shared/data-access/api.types';
import { bloquearEnLectura, esLectura, modoFormulario } from '@shared/forms/lectura';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from '@shared/forms/secciones';
import { applyServerErrors } from '@shared/forms/server-errors';
import {
  AccionMenu,
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  DialogoService,
  EstadoVacio,
  FichaIncrustable,
  FuenteReferencia,
  Icono,
  InputCampo,
  MenuAcciones,
  ModoFormulario,
  OpcionSegmentado,
  SeccionFormularioPanel,
  SeccionesFormulario,
  Segmentado,
  SelectorReferencia,
  Sello,
  SelloFicha,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { DetalleRecepcion } from '../components/detalle-recepcion';
import {
  EstadoProducto,
  FacturaPorRecibirDto,
  OrdenPorRecibirDto,
  OrdenReferencia,
  ProveedorReferencia,
  RecepcionDetalleDto,
  VarianteDeLinea,
} from '../data-access/models/recepcion.dto';
import {
  CANTIDAD_MAXIMA,
  DatosItem,
  ESTADOS_PRODUCTO,
  FACTURAS_MAXIMAS,
  ITEM_SIN_ORDEN,
  ItemCargado,
  LINEAS_MAXIMAS,
  MOTIVO_MAXIMO,
  NUMERO_REMITO_MAXIMO,
  OBSERVACIONES_MAXIMAS,
  OBSERVACION_LINEA_MAXIMA,
  ORDENES_MAXIMAS,
  TIPOS_REMITO,
  agruparItems,
  claveDeItem,
  datosDeLineaDeOrden,
  errorDeRemito,
  itemsDeFacturas,
  principalDe,
  resumenDe,
  sobranteNoAdmitido,
  superaTolerancia,
  textoDeTolerancia,
  textoParaResolver,
} from '../data-access/recepcion';
import { RecepcionesApi } from '../data-access/recepciones.api';
import {
  fuenteFacturas,
  fuenteFacturasAsociadas,
  fuenteOrdenes,
  fuenteProveedores,
  fuenteVariantes,
  lineasPendientes,
} from '../data-access/referencias';

type LineaForm = FormGroup<{
  /** Ítem del remito: reúne las líneas de una misma variante en distintos estados. No viaja a la API. */
  item: FormControl<number>;
  lineaOrdenId: FormControl<number | null>;
  varianteId: FormControl<number | null>;
  cantidadRemito: FormControl<number | null>;
  cantidadRecibida: FormControl<number | null>;
  estadoProducto: FormControl<EstadoProducto>;
  observacion: FormControl<string>;
}>;
type CampoLinea = 'cantidadRemito' | 'cantidadRecibida' | 'observacion' | 'estadoProducto';
type CampoRecepcion =
  | 'proveedorId'
  | 'numeroRemito'
  | 'fechaRecepcion'
  | 'ordenIds'
  | 'facturaIds'
  | 'observaciones'
  | 'lineas'
  | 'motivoAprobacion';

/** Documentos contra los que se registra el remito, según cuál llegó antes. */
type Documentos = 'ORDENES' | 'FACTURAS';

/** Aviso debajo de una línea: informativo, para resolver o un error que impide registrar la recepción. */
interface AvisoLinea {
  texto: string;
  tono: 'neutro' | 'adv' | 'error';
}

/** Fila de grupo de las líneas: una orden, con sus facturas si el remito se registra contra ellas, o las variantes que no figuran en ninguna. */
interface GrupoLineas {
  titulo: string;
  meta: string | null;
}

/** Línea del formulario con lo que la pantalla deriva de ella y de su ítem. */
interface VistaLinea {
  control: LineaForm;
  datos: DatosItem;
  /** Grupo que empieza en esta línea; `null` si continúa el anterior. */
  grupo: GrupoLineas | null;
  /** No es la primera línea de su ítem: «Mismo ítem, otro estado». */
  continuacion: boolean;
  /** Figura en una orden o en una factura: muestra su nombre, sin selector. */
  fija: boolean;
  paraResolver: boolean;
  avisos: AvisoLinea[];
  /** Reglas que la línea no cumple, por campo. */
  reglas: Partial<Record<CampoLinea, string>>;
  acciones: AccionMenu[];
  estados: { valor: EstadoProducto; texto: string; ocupado: boolean }[];
}

/** Datos obligatorios: un texto con solo espacios no informa nada. */
function conTexto(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() ? null : { required: true };
}

function noFutura(control: AbstractControl<string>): ValidationErrors | null {
  return control.value > diaDeHoy() ? { futura: true } : null;
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

const fecha = new FechaPipe();

/**
 * Formulario único de una recepción de mercadería (mockups 41 a 43). En el alta, la cabecera del remito con sus órdenes o,
 * si llegaron antes, con las facturas que esperan su mercadería, una línea por variante y estado agrupada por orden y precargada con lo pendiente, y el pie con lo que entra al stock y
 * lo que queda para resolver; al guardarse queda definitiva. Su ficha (`:id/ver` o un modal desde «Ver») muestra los
 * mismos datos en solo lectura, con la resolución de cada incidencia, los movimientos de stock y el remito escaneado.
 */
@Component({
  selector: 'app-recepcion-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    SeccionesFormulario,
    SeccionFormularioPanel,
    Campo,
    InputCampo,
    SelectorReferencia,
    Segmentado,
    MenuAcciones,
    BarraAcciones,
    Boton,
    Icono,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
    FechaPipe,
    DetalleRecepcion,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recepcion-form-page.html',
  styleUrl: './recepcion-form-page.scss',
})
export default class RecepcionFormPage implements FichaIncrustable {
  private readonly api = inject(RecepcionesApi);
  private readonly auth = inject(AuthStore);
  private readonly descargas = inject(Descargas);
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

  /** Una recepción guardada no se edita: con un id, siempre se muestra su ficha. */
  protected readonly lectura = computed(() => esLectura(this.modo()) || this.id() !== undefined);

  protected readonly hoy = diaDeHoy();
  protected readonly lineasMaximas = LINEAS_MAXIMAS;
  protected readonly ordenesMaximas = ORDENES_MAXIMAS;
  protected readonly facturasMaximas = FACTURAS_MAXIMAS;
  protected readonly cantidadMaxima = CANTIDAD_MAXIMA;
  protected readonly numeroMaximo = NUMERO_REMITO_MAXIMO;
  protected readonly observacionesMaximas = OBSERVACIONES_MAXIMAS;
  protected readonly observacionMaxima = OBSERVACION_LINEA_MAXIMA;
  protected readonly motivoMaximo = MOTIVO_MAXIMO;
  protected readonly tiposRemito = TIPOS_REMITO.join(',');
  protected readonly nombreVariante = nombreVariante;

  // --- Permisos ----------------------------------------------------------------------------
  protected readonly puedeRegistrar = computed(() => this.auth.puede('recepciones:registrar'));
  protected readonly puedeResolver = computed(() => this.auth.puede('recepciones:resolver'));
  protected readonly puedeSinOrden = computed(() => this.auth.puede('compras:registrar-sin-orden'));
  protected readonly puedeAprobar = computed(() => this.auth.puede('compras:aprobar-tolerancia'));
  protected readonly veOrdenes = computed(() => this.auth.puede('compras:gestionar'));

  // --- Ficha de una recepción guardada -------------------------------------------------------
  protected readonly idRecepcion = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  protected readonly detalle = httpResource<Respuesta<RecepcionDetalleDto>>(() => {
    const id = this.idRecepcion();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  protected readonly recepcion = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly noEncontrada = computed(
    () =>
      this.id() !== undefined &&
      (this.idRecepcion() === null || codigoDe(this.detalle.error()) === 'NO_ENCONTRADO'),
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() && !this.noEncontrada()
      ? textoDeError(codigoDe(this.detalle.error()))
      : null,
  );
  protected readonly cargando = computed(() => this.id() !== undefined && !this.recepcion());

  readonly fichaTitulo = computed(() => {
    const recepcion = this.recepcion();
    return recepcion ? `Remito ${recepcion.numeroRemito}` : null;
  });
  readonly fichaSello = computed<SelloFicha | null>(() =>
    this.recepcion()?.incidenciasPendientes ? { texto: 'Con incidencias', tono: 'adv' } : null,
  );
  /** Descarga o subida del remito escaneado en curso. */
  protected readonly moviendoRemito = signal(false);
  protected readonly resumenLectura = computed(() => {
    const recepcion = this.recepcion();
    if (!recepcion) return null;
    const lineas = cantidad(recepcion.lineas.length, 'línea', 'líneas');
    return `${lineas}, ${cantidad(recepcion.unidadesRecibidas, 'unidad recibida', 'unidades recibidas')}`;
  });

  // --- Formulario --------------------------------------------------------------------------
  protected readonly form = this.fb.group({
    proveedorId: this.fb.control<number | null>(null, Validators.required),
    numeroRemito: this.fb.control('', [conTexto, Validators.maxLength(NUMERO_REMITO_MAXIMO)]),
    fechaRecepcion: this.fb.control(diaDeHoy(), [Validators.required, noFutura]),
    sinOrden: this.fb.control(false),
    ordenIds: this.fb.control<number[]>([]),
    facturaIds: this.fb.control<number[]>([]),
    observaciones: this.fb.control('', Validators.maxLength(OBSERVACIONES_MAXIMAS)),
    lineas: this.fb.array<LineaForm>([]),
    motivoAprobacion: this.fb.control('', Validators.maxLength(MOTIVO_MAXIMO)),
  });
  protected get lineas() {
    return this.form.controls.lineas;
  }

  /** Cambia con cada evento del formulario (valor, estado, errores del servidor, líneas agregadas o quitadas). */
  private readonly version = toSignal(this.form.events, { initialValue: null });
  private readonly valores = computed(() => {
    this.version();
    return this.form.getRawValue();
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  private readonly SECCIONES: SeccionCampos<CampoRecepcion>[] = [
    {
      id: 'remito',
      etiqueta: 'Remito',
      campos: ['proveedorId', 'numeroRemito', 'fechaRecepcion', 'observaciones'],
      contar: () => (this.errorDocumentos() ? 1 : 0),
    },
    { id: 'lineas', etiqueta: 'Líneas', campos: [], contar: () => this.erroresDeLineas() },
  ];
  protected readonly estado = estadoSecciones(this.form, this.SECCIONES, this.enviado, () => ({
    lineas: this.lectura()
      ? (this.recepcion()?.lineas.length ?? null)
      : this.valores().lineas.length,
  }));
  private readonly ficha = viewChild(SeccionesFormulario);
  private readonly avisoTolerancia = viewChild<ElementRef<HTMLElement>>('avisoTolerancia');

  // --- Proveedor ---------------------------------------------------------------------------
  protected readonly fuenteProveedor = fuenteProveedores(this.api);
  /** Proveedor de las órdenes y las líneas cargadas: el último elegido y confirmado. */
  protected readonly proveedor = signal<ProveedorReferencia | null>(null);
  protected readonly proveedorActual = computed<ProveedorReferencia | null>(() => {
    const r = this.recepcion();
    return r
      ? { id: r.proveedorId, razonSocial: r.proveedor, cuit: r.cuitProveedor }
      : this.proveedor();
  });

  // --- Documentos: órdenes o facturas --------------------------------------------------------
  protected readonly opcionesDocumentos: OpcionSegmentado<Documentos>[] = [
    { valor: 'ORDENES', etiqueta: 'Órdenes' },
    { valor: 'FACTURAS', etiqueta: 'Facturas' },
  ];
  private readonly documentos = signal<Documentos>('ORDENES');
  /** Opción marcada en el control: vuelve a `documentos` si la persona cancela el cambio. */
  protected readonly documentosElegidos = signal<Documentos>('ORDENES');
  protected readonly contraFacturas = computed(
    () => this.documentos() === 'FACTURAS' && !this.valores().sinOrden,
  );

  protected readonly fuenteFactura = fuenteFacturas(this.api, () => this.proveedor()?.id ?? 0);
  protected readonly fuenteFacturasAsociadas = fuenteFacturasAsociadas;
  /** Facturas elegidas alguna vez, por id, con lo que les falta cubrir. */
  private readonly facturas = signal<ReadonlyMap<number, FacturaPorRecibirDto>>(new Map());
  private readonly facturasElegidas = computed(() =>
    this.valores().facturaIds.flatMap((id) => this.facturas().get(id) ?? []),
  );
  private readonly itemsFacturados = computed(() => itemsDeFacturas(this.facturasElegidas()));
  /** Ítems con los que se precargaron las líneas: al cambiar las facturas, se actualiza solo lo que cambió. */
  private itemsCargados: readonly DatosItem[] = [];

  protected readonly fuenteOrden = fuenteOrdenes(this.api, () => this.proveedor()?.id ?? 0);
  /** Órdenes elegidas con sus líneas, por id. */
  private readonly ordenes = signal<ReadonlyMap<number, OrdenPorRecibirDto>>(new Map());
  private readonly ordenesElegidas = computed(() =>
    this.valores().ordenIds.flatMap((id) => this.ordenes().get(id) ?? []),
  );
  protected readonly ordenesActuales = computed<OrdenReferencia[]>(
    () => this.recepcion()?.ordenes ?? [],
  );
  /**
   * Proveedor del selector de órdenes o de facturas, como lista de uno: al cambiarlo, la plantilla crea el selector de
   * nuevo y no conserva la cantidad de registros ni las búsquedas del anterior.
   */
  protected readonly proveedorDeDocumentos = computed(() => {
    const proveedor = this.proveedor();
    return proveedor && !this.valores().sinOrden ? [proveedor.id] : [];
  });
  protected readonly errorDocumentos = computed(() => {
    const valores = this.valores();
    const { ordenIds, facturaIds } = this.form.controls;
    const control = this.contraFacturas() ? facturaIds : ordenIds;
    const servidor = control.errors?.['servidor'] as string | undefined;
    if (servidor) return textoDeError(servidor);
    if (!this.enviado() || this.lectura() || valores.sinOrden || !this.proveedor()) return null;
    if (this.contraFacturas()) return this.errorDeFacturas();
    if (valores.ordenIds.length === 0) {
      return this.puedeSinOrden()
        ? 'Seleccionar al menos una orden de compra o marcar «Registrar sin orden».'
        : 'Seleccionar al menos una orden de compra.';
    }
    const sinLineas = this.ordenesElegidas().find(
      (orden) => !valores.lineas.some((l) => this.datosDe(l.item).ordenId === orden.id),
    );
    return sinLineas
      ? `La orden ${sinLineas.numeroOrden} no tiene líneas en la recepción. Agregar una de sus variantes o quitar la orden.`
      : null;
  });

  private errorDeFacturas(): string | null {
    const { facturaIds, lineas } = this.valores();
    if (facturaIds.length === 0) return 'Seleccionar al menos una factura.';
    const claves = new Set(lineas.map((l) => claveDeItem(this.datosDe(l.item))));
    const sinLineas = this.facturasElegidas().find(
      (factura) => !itemsDeFacturas([factura]).some((i) => claves.has(claveDeItem(i))),
    );
    return sinLineas
      ? `La factura ${sinLineas.denominacion} no tiene líneas en la recepción. Agregar una de sus variantes o quitar la factura.`
      : null;
  }

  // --- Remito escaneado ----------------------------------------------------------------------
  protected readonly archivo = signal<File | null>(null);
  protected readonly errorArchivo = signal<string | null>(null);

  // --- Líneas ------------------------------------------------------------------------------
  private siguienteItem = 0;
  /** Variante, orden y máximo de cada ítem. */
  private readonly datosItems = signal<ReadonlyMap<number, DatosItem>>(new Map());
  private readonly fuentes = new Map<number, FuenteReferencia<VarianteDeLinea>>();

  private readonly items = computed(() => agruparItems(this.valores().lineas));
  private readonly conOrdenes = computed(() => this.valores().ordenIds.length > 0);
  private readonly itemsSuperados = computed(
    () =>
      new Set(
        this.items()
          .filter((i) => superaTolerancia(i, this.datosDe(i.item), this.conOrdenes()))
          .map((i) => i.item),
      ),
  );
  /** Líneas cuya cantidad del remito supera la tolerancia de cantidad. */
  protected readonly superadas = computed(() => this.itemsSuperados().size);
  protected readonly tituloTolerancia = computed(
    () =>
      `La recepción supera la tolerancia de cantidad en ${cantidad(this.superadas(), 'línea', 'líneas')}.`,
  );
  /** Sin motivo, una tolerancia superada no se registra aunque la sesión pueda aprobarla. */
  protected readonly errorMotivo = computed(() => {
    const motivo = this.valores().motivoAprobacion;
    const control = this.form.controls.motivoAprobacion;
    if (this.superadas() === 0 || !this.puedeAprobar()) return null;
    if (!(this.enviado() || control.touched)) return null;
    if (control.errors) return textoDeValidacion(control.errors);
    return motivo.trim() ? null : 'Campo obligatorio.';
  });

  protected readonly vistas = computed<VistaLinea[]>(() => {
    this.version();
    const items = new Map(this.items().map((i) => [i.item, i]));
    const vistos = new Set<number>();
    let grupoAnterior: number | null | undefined;
    return this.lineas.controls.map((control) => {
      const item = items.get(control.controls.item.value)!;
      const datos = this.datosDe(item.item);
      const continuacion = vistos.has(item.item);
      vistos.add(item.item);
      const empiezaGrupo = grupoAnterior === undefined || grupoAnterior !== datos.ordenId;
      grupoAnterior = datos.ordenId;
      return this.vistaDe(control, item, datos, continuacion, empiezaGrupo);
    });
  });

  protected readonly resumen = computed(() => {
    const resumen = resumenDe(this.items());
    const esperados = this.contraFacturas()
      ? this.itemsFacturados()
      : this.ordenesElegidas().flatMap((o) => o.lineas.map((l) => datosDeLineaDeOrden(o.id, l)));
    const pendiente = esperados.reduce((suma, datos) => {
      const clave = claveDeItem(datos);
      const item = this.items().find((i) => claveDeItem(this.datosDe(i.item)) === clave);
      // Una factura se cubre con lo que declara el remito; una orden, con lo que consume
      const tomado = (this.contraFacturas() ? item?.remito : item?.consumo) ?? 0;
      return suma + Math.max(datos.pendiente - tomado, 0);
    }, 0);
    return {
      entran: cantidad(resumen.entran, 'unidad conforme', 'unidades conformes'),
      paraResolver: textoParaResolver(resumen),
      pendiente: cantidad(pendiente, 'unidad', 'unidades'),
      remito: resumen.remito,
    };
  });
  protected readonly resumenLineas = computed(() => {
    const { ordenIds, facturaIds, lineas } = this.valores();
    if (lineas.length === 0) return null;
    const unidades = `${cantidad(this.resumen().remito, 'unidad', 'unidades')} en el remito`;
    if (this.contraFacturas()) {
      return `De ${cantidad(facturaIds.length, 'factura', 'facturas')}; ${unidades}`;
    }
    return ordenIds.length
      ? `De ${cantidad(ordenIds.length, 'orden', 'órdenes')}; ${unidades}`
      : `Sin orden de compra; ${unidades}`;
  });
  protected readonly errorLineas = computed(() => {
    const { lineas, ordenIds, facturaIds, sinOrden } = this.valores();
    const conDocumentos = sinOrden || ordenIds.length > 0 || facturaIds.length > 0;
    return this.enviado() && lineas.length === 0 && conDocumentos
      ? 'La recepción requiere al menos una línea.'
      : null;
  });

  constructor() {
    bloquearEnLectura(this.form, this.lectura);
    nombrarMiga(() => (this.modo() === 'lectura' ? this.fichaTitulo() : null));
    // Quitar una orden quita sus líneas
    this.form.controls.ordenIds.valueChanges.pipe(takeUntilDestroyed()).subscribe((ids) => {
      // Contra facturas, los ítems también tienen orden, pero no dependen de las órdenes elegidas
      if (this.documentos() === 'FACTURAS') return;
      this.quitarItems(({ ordenId }) => ordenId !== null && !ids.includes(ordenId));
    });
    this.form.controls.facturaIds.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((ids) => this.precargarFacturas(ids));
    effect(() => {
      const recepcion = this.recepcion();
      if (!recepcion) return;
      untracked(() =>
        this.form.patchValue({
          proveedorId: recepcion.proveedorId,
          numeroRemito: recepcion.numeroRemito,
          fechaRecepcion: recepcion.fechaRecepcion,
          ordenIds: recepcion.ordenes.map((o) => o.id),
          facturaIds: recepcion.facturas.map((f) => f.id),
          observaciones: recepcion.observaciones ?? '',
          motivoAprobacion: recepcion.motivoAprobacion ?? '',
        }),
      );
    });
  }

  // --- Títulos -----------------------------------------------------------------------------
  protected titulo(): string {
    return this.lectura() ? (this.fichaTitulo() ?? 'Recepción') : 'Nueva recepción';
  }

  protected bajada(): string | null {
    if (!this.lectura()) {
      return 'Registra el remito del proveedor. Al guardarla, las unidades conformes entran al stock; las no conformes y las diferencias con el remito quedan para que compras las resuelva. Una recepción guardada no se modifica.';
    }
    const r = this.recepcion();
    if (!r) return null;
    const incidencias = r.incidenciasPendientes
      ? ` Tiene ${cantidad(r.incidenciasPendientes, 'incidencia', 'incidencias')} para resolver.`
      : '';
    return `${cierreDeOracion(r.proveedor)} Recibida el ${fecha.transform(r.fechaRecepcion)} por ${cierreDeOracion(r.receptor)}${incidencias} Una recepción guardada no se modifica.`;
  }

  // --- Errores -----------------------------------------------------------------------------
  protected errorDe(
    campo: 'proveedorId' | 'numeroRemito' | 'fechaRecepcion' | 'observaciones',
  ): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['futura']) return textoDeError('RECEPCION_FECHA_FUTURA');
    return textoDeValidacion(control.errors);
  }

  /** Error de una variante que no figura en las órdenes, o de la línea de orden que rechazó la API. */
  protected errorDeVariante(linea: LineaForm): string | null {
    const { lineaOrdenId, varianteId } = linea.controls;
    const servidor = (lineaOrdenId.errors ?? varianteId.errors)?.['servidor'] as string | undefined;
    if (servidor) return textoDeError(servidor);
    if (!(varianteId.touched || this.enviado())) return null;
    return varianteId.errors ? 'Seleccionar una variante o quitar la línea.' : null;
  }

  protected errorDeLinea(vista: VistaLinea, campo: CampoLinea): string | null {
    const control = vista.control.controls[campo];
    if (control.disabled) return null;
    const errores = control.errors;
    const visible = control.touched || this.enviado();
    // El texto completo de un rechazo de la API va debajo de la línea, donde entra
    if (errores?.['servidor']) return 'Revisar el valor.';
    if (errores && visible) {
      if (errores['required']) return 'Obligatorio.';
      if (errores['pattern']) return 'Número entero.';
      return textoDeValidacion(errores);
    }
    return vista.reglas[campo] ?? null;
  }

  private erroresDeLineas(): number {
    const campos = this.vistas().reduce(
      (suma, vista) =>
        suma +
        (this.errorDeVariante(vista.control) ? 1 : 0) +
        (['cantidadRemito', 'cantidadRecibida', 'estadoProducto', 'observacion'] as const).filter(
          (campo) => this.errorDeLinea(vista, campo) !== null,
        ).length,
      0,
    );
    return campos + (this.errorLineas() ? 1 : 0) + (this.errorMotivo() ? 1 : 0);
  }

  protected aviso(): string | null {
    return avisoDeErrores(this.estado());
  }

  // --- Proveedor ---------------------------------------------------------------------------
  /**
   * Elige el proveedor. Si cambia con órdenes o líneas cargadas, pide confirmación y las quita, porque dependen de él. Si
   * la persona cancela, el campo vuelve al proveedor anterior.
   */
  protected elegirProveedor(elegido: ProveedorReferencia): void {
    const anterior = this.proveedor();
    if (anterior?.id === elegido.id) return;
    const conDatos = this.conDocumentos() || this.lineas.controls.some((l) => this.tieneDatos(l));
    if (!anterior || !conDatos) {
      this.aplicarProveedor(elegido);
      return;
    }
    this.dialogo
      .confirmar({
        titulo: 'Cambiar el proveedor',
        mensaje:
          'Los documentos y las líneas de una recepción dependen de su proveedor. Al reemplazar a ' +
          `${anterior.razonSocial} por ${elegido.razonSocial} se quitan los documentos seleccionados y las líneas cargadas.`,
        accion: 'Cambiar proveedor',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirma) => {
        if (confirma) this.aplicarProveedor(elegido);
        else this.form.controls.proveedorId.setValue(anterior.id);
      });
  }

  private aplicarProveedor(elegido: ProveedorReferencia): void {
    this.proveedor.set(elegido);
    this.quitarDocumentos();
    if (this.form.controls.sinOrden.value) this.agregarVariante();
  }

  // --- Documentos ----------------------------------------------------------------------------
  private conDocumentos(): boolean {
    const { ordenIds, facturaIds } = this.form.controls;
    return ordenIds.value.length > 0 || facturaIds.value.length > 0;
  }

  private quitarDocumentos(): void {
    this.form.controls.ordenIds.setValue([]);
    this.form.controls.facturaIds.setValue([]);
    this.ordenes.set(new Map());
    this.facturas.set(new Map());
    this.itemsCargados = [];
    this.quitarItems(() => true);
  }

  /** Cambia entre registrar contra órdenes o contra facturas, que no se combinan; con datos cargados, pide confirmación. */
  protected cambiarDocumentos(opcion: string): void {
    const elegidos = opcion as Documentos;
    const anteriores = this.documentos();
    this.documentosElegidos.set(elegidos);
    if (elegidos === anteriores) return;
    const aplicar = () => {
      this.quitarDocumentos();
      this.documentos.set(elegidos);
    };
    if (!this.conDocumentos()) {
      aplicar();
      return;
    }
    this.dialogo
      .confirmar({
        titulo: 'Cambiar los documentos del remito',
        mensaje:
          'El remito se registra contra órdenes de compra o contra las facturas que llegaron antes. Al cambiarlo se quitan los documentos seleccionados y sus líneas.',
        accion: 'Cambiar documentos',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirma) => {
        if (confirma) aplicar();
        else this.documentosElegidos.set(anteriores);
      });
  }

  protected agregarFactura(factura: FacturaPorRecibirDto): void {
    this.facturas.update((mapa) => new Map(mapa).set(factura.id, factura));
    this.precargarFacturas(this.form.controls.facturaIds.value);
  }

  /**
   * Lleva a las líneas lo que esperan las facturas elegidas: agrega los ítems nuevos, suma lo pendiente de un ítem que
   * está en varias, sin cambiar las cantidades corregidas a mano, y quita los que ya no figuran en ninguna.
   */
  private precargarFacturas(ids: readonly number[]): void {
    if (this.documentos() !== 'FACTURAS') return;
    const items = itemsDeFacturas(ids.flatMap((id) => this.facturas().get(id) ?? []));
    const anteriores = new Set(this.itemsCargados.map(claveDeItem));
    const actuales = new Set(items.map(claveDeItem));
    this.itemsCargados = items;
    this.quitarItems((datos) => datos.ordenId !== null && !actuales.has(claveDeItem(datos)));
    for (const datos of items) {
      const clave = claveDeItem(datos);
      const item = this.itemDe((d) => d.ordenId !== null && claveDeItem(d) === clave);
      if (item !== null) this.actualizarPendiente(item, datos);
      else if (!anteriores.has(clave) && datos.pendiente > 0) this.insertarItem(datos);
    }
  }

  private insertarItem(datos: DatosItem): void {
    this.insertar(
      this.crearLinea(this.nuevoItem(datos), {
        lineaOrdenId: datos.lineaOrdenId,
        varianteId: datos.variante?.varianteId ?? null,
        cantidadRemito: datos.pendiente,
        cantidadRecibida: datos.pendiente,
      }),
    );
  }

  private actualizarPendiente(item: number, datos: DatosItem): void {
    const { pendiente: anterior } = this.datosDe(item);
    this.actualizarDatos(item, datos);
    const [linea, ...otras] = this.lineasDe(item);
    if (!linea || otras.length) return;
    for (const control of [linea.controls.cantidadRemito, linea.controls.cantidadRecibida]) {
      if (control.value === anterior) control.setValue(datos.pendiente);
    }
  }

  /**
   * Agrega las líneas de la orden elegida, precargadas con lo pendiente (decisiones de implementación,
   * RECEPCIÓN_MERCADERÍA). Una variante que ya se había cargado sin orden pasa a su línea de orden con sus cantidades.
   */
  protected agregarOrden(elegida: OrdenReferencia): void {
    // El selector entrega la fila de la búsqueda, que trae las líneas de la orden
    const orden = elegida as OrdenPorRecibirDto;
    this.ordenes.update((mapa) => new Map(mapa).set(orden.id, orden));
    for (const linea of orden.lineas) {
      const suelta = this.itemDe(
        (d) => d.lineaOrdenId === null && d.variante?.varianteId === linea.varianteId,
      );
      if (suelta !== null) this.ubicar(suelta, datosDeLineaDeOrden(orden.id, linea));
      else if (linea.pendiente > 0) this.insertarItem(datosDeLineaDeOrden(orden.id, linea));
    }
    this.quitarItems((d) => d.lineaOrdenId === null && d.variante === null);
  }

  /** «Registrar sin orden»: quita los documentos con sus líneas, previa confirmación, y ofrece la primera línea. */
  protected cambiarSinOrden(): void {
    const { sinOrden } = this.form.controls;
    if (!sinOrden.value) {
      // Contra facturas no se conservan las variantes cargadas sin ellas
      if (this.documentos() === 'FACTURAS') this.quitarDocumentos();
      return;
    }
    const aplicar = () => {
      const { ordenIds, facturaIds } = this.form.controls;
      ordenIds.setValue([]);
      facturaIds.setValue([]);
      if (this.lineas.length === 0 && this.proveedor()) this.agregarVariante();
    };
    if (!this.conDocumentos()) {
      aplicar();
      return;
    }
    this.dialogo
      .confirmar({
        titulo: 'Registrar sin orden',
        mensaje:
          'Una recepción sin orden no actualiza lo pendiente de las órdenes de compra ni de las facturas. Se quitan los documentos seleccionados y sus líneas.',
        accion: 'Registrar sin orden',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirma) => {
        if (confirma) aplicar();
        else sinOrden.setValue(false);
      });
  }

  // --- Remito escaneado ----------------------------------------------------------------------
  protected elegirArchivo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    // Permite volver a elegir el mismo archivo
    entrada.value = '';
    if (!archivo) return;
    const error = errorDeRemito(archivo);
    this.errorArchivo.set(error);
    if (error) return;
    if (this.lectura()) this.adjuntarRemito(archivo);
    else this.archivo.set(archivo);
  }

  // --- Líneas ------------------------------------------------------------------------------
  protected datosDe(item: number): DatosItem {
    return this.datosItems().get(item) ?? ITEM_SIN_ORDEN;
  }

  /** Agrega una línea para elegir una variante: una que no figura en las órdenes o una línea de orden sin cargar. */
  protected agregarVariante(): void {
    if (this.lineas.length >= LINEAS_MAXIMAS) return;
    this.insertar(this.crearLinea(this.nuevoItem(ITEM_SIN_ORDEN)));
  }

  /**
   * Asigna la variante elegida a su ítem. Si figura en una de las órdenes seleccionadas (una línea que se quitó o que ya
   * no tenía pendiente), la línea pasa al grupo de esa orden y la consume.
   */
  protected elegirVariante(linea: LineaForm, variante: VarianteDeLinea): void {
    const item = linea.controls.item.value;
    if (this.contraFacturas()) {
      const datos = this.sinCargar(variante.varianteId)[0];
      if (datos) this.ubicar(item, datos);
      return;
    }
    for (const orden of this.ordenesElegidas()) {
      const deOrden = orden.lineas.find(
        (l) =>
          l.varianteId === variante.varianteId &&
          this.itemDe((d) => d.lineaOrdenId === l.lineaOrdenId) === null,
      );
      if (deOrden) {
        this.ubicar(item, datosDeLineaDeOrden(orden.id, deOrden));
        return;
      }
    }
    this.actualizarDatos(item, { ...ITEM_SIN_ORDEN, variante });
    for (const propia of this.lineasDe(item)) {
      propia.controls.varianteId.setValue(variante.varianteId);
    }
  }

  /** Ítems de las facturas con esa variante que no tienen su línea. */
  private sinCargar(varianteId: number): DatosItem[] {
    return this.itemsFacturados().filter(
      (datos) =>
        datos.variante?.varianteId === varianteId &&
        this.itemDe((d) => d.ordenId !== null && claveDeItem(d) === claveDeItem(datos)) === null,
    );
  }

  protected fuenteDe(item: number): FuenteReferencia<VarianteDeLinea> {
    let fuente = this.fuentes.get(item);
    if (!fuente) {
      fuente = fuenteVariantes(
        this.api,
        () => this.proveedor()?.id ?? 0,
        (varianteId) => this.estaCargada(varianteId, item),
        () =>
          this.contraFacturas() ? this.itemsFacturados().flatMap((i) => i.variante ?? []) : null,
      );
      this.fuentes.set(item, fuente);
    }
    return fuente;
  }

  /** Si la variante ya tiene su línea en otro ítem y ninguna línea de las órdenes queda sin cargar. */
  private estaCargada(varianteId: number, item: number): boolean {
    if (this.contraFacturas()) return this.sinCargar(varianteId).length === 0;
    const deOrdenes = this.ordenesElegidas()
      .flatMap((orden) => orden.lineas)
      .filter((l) => l.varianteId === varianteId);
    if (deOrdenes.length > 0) {
      return deOrdenes.every((l) => this.itemDe((d) => d.lineaOrdenId === l.lineaOrdenId) !== null);
    }
    const otro = this.itemDe((d, id) => id !== item && d.variante?.varianteId === varianteId);
    return otro !== null;
  }

  /** «Dividir por estado»: otra línea del mismo ítem, en el primer estado que todavía no tiene (RNS-REC-08). */
  private dividir(item: number): void {
    const propias = this.lineasDe(item);
    const ocupados = propias.map((l) => l.controls.estadoProducto.value);
    const estadoProducto = ESTADOS_PRODUCTO.find((e) => !ocupados.includes(e));
    if (!estadoProducto || this.lineas.length >= LINEAS_MAXIMAS) return;
    const { lineaOrdenId, varianteId } = propias[0]!.controls;
    const nueva = this.crearLinea(item, {
      lineaOrdenId: lineaOrdenId.value,
      varianteId: varianteId.value,
      estadoProducto,
    });
    nueva.controls.cantidadRemito.disable();
    this.lineas.insert(this.lineas.controls.indexOf(propias.at(-1)!) + 1, nueva);
    this.ubicarRemito(item);
  }

  /** Quita una línea. Si llevaba la cantidad del remito, pasa a la línea principal que queda en el ítem. */
  private quitarLinea(linea: LineaForm): void {
    const item = linea.controls.item.value;
    const remito = this.remitoDe(item);
    this.lineas.removeAt(this.lineas.controls.indexOf(linea));
    if (this.lineasDe(item).length) this.ubicarRemito(item, remito);
    else this.olvidar(new Set([item]));
  }

  /** La cantidad del remito se informa una sola vez por ítem: en su línea principal; en las demás vale 0 (RNS-REC-08). */
  private ubicarRemito(item: number, remito = this.remitoDe(item)): void {
    const propias = this.lineasDe(item);
    const principal = principalDe(propias, (l) => l.controls.estadoProducto.value);
    for (const linea of propias) {
      const control = linea.controls.cantidadRemito;
      if (linea === principal) {
        if (control.enabled && control.value === remito) continue;
        control.enable();
        control.setValue(remito);
      } else {
        control.setValue(0);
        control.disable();
      }
    }
  }

  private remitoDe(item: number): number | null {
    return (
      this.lineasDe(item).find((l) => l.controls.cantidadRemito.enabled)?.controls.cantidadRemito
        .value ?? null
    );
  }

  private lineasDe(item: number): LineaForm[] {
    return this.lineas.controls.filter((l) => l.controls.item.value === item);
  }

  private itemDe(condicion: (datos: DatosItem, item: number) => boolean): number | null {
    for (const [item, datos] of this.datosItems()) if (condicion(datos, item)) return item;
    return null;
  }

  private nuevoItem(datos: DatosItem): number {
    const item = ++this.siguienteItem;
    this.actualizarDatos(item, datos);
    return item;
  }

  private actualizarDatos(item: number, datos: DatosItem): void {
    this.datosItems.update((mapa) => new Map(mapa).set(item, datos));
  }

  private olvidar(items: ReadonlySet<number>): void {
    for (const item of items) this.fuentes.delete(item);
    this.datosItems.update((mapa) => new Map([...mapa].filter(([item]) => !items.has(item))));
  }

  /** Quita los ítems que cumplen la condición, con todas sus líneas. */
  private quitarItems(condicion: (datos: DatosItem) => boolean): void {
    const items = new Set(
      [...this.datosItems()].filter(([, datos]) => condicion(datos)).map(([item]) => item),
    );
    if (items.size === 0) return;
    for (let i = this.lineas.length - 1; i >= 0; i--) {
      if (items.has(this.lineas.at(i).controls.item.value)) this.lineas.removeAt(i);
    }
    this.olvidar(items);
  }

  /** Pasa un ítem a una línea de sus documentos, con las cantidades que ya tenía, y lo ubica en el grupo de su orden. */
  private ubicar(item: number, datos: DatosItem): void {
    const propias = this.lineasDe(item);
    for (const propia of propias) this.lineas.removeAt(this.lineas.controls.indexOf(propia));
    this.actualizarDatos(item, datos);
    for (const propia of propias) {
      propia.patchValue({
        lineaOrdenId: datos.lineaOrdenId,
        varianteId: datos.variante?.varianteId ?? null,
      });
      this.insertar(propia);
    }
  }

  /** Inserta la línea al final de su grupo: las variantes que no figuran en las órdenes van después de todas. */
  private insertar(linea: LineaForm): void {
    const ordenDe = (l: LineaForm) => this.datosDe(l.controls.item.value).ordenId;
    const grupo = ordenDe(linea);
    const controles = this.lineas.controls;
    const ultima = controles.map(ordenDe).lastIndexOf(grupo);
    const primeraSuelta = controles.findIndex((l) => ordenDe(l) === null);
    const indice =
      ultima >= 0
        ? ultima + 1
        : grupo !== null && primeraSuelta >= 0
          ? primeraSuelta
          : controles.length;
    this.lineas.insert(indice, linea);
  }

  private crearLinea(
    item: number,
    valores: Partial<ReturnType<LineaForm['getRawValue']>> = {},
  ): LineaForm {
    const validadores = [
      Validators.required,
      Validators.min(0),
      Validators.max(CANTIDAD_MAXIMA),
      Validators.pattern(/^\d+$/),
    ];
    const linea: LineaForm = this.fb.group({
      item: this.fb.control(item),
      lineaOrdenId: this.fb.control<number | null>(valores.lineaOrdenId ?? null),
      varianteId: this.fb.control<number | null>(valores.varianteId ?? null, Validators.required),
      cantidadRemito: this.fb.control<number | null>(valores.cantidadRemito ?? null, validadores),
      cantidadRecibida: this.fb.control<number | null>(
        valores.cantidadRecibida ?? null,
        validadores,
      ),
      estadoProducto: this.fb.control<EstadoProducto>(valores.estadoProducto ?? 'CONFORME'),
      observacion: this.fb.control('', Validators.maxLength(OBSERVACION_LINEA_MAXIMA)),
    });
    // Con otro estado puede cambiar la línea principal del ítem, que lleva la cantidad del remito
    linea.controls.estadoProducto.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.ubicarRemito(item));
    return linea;
  }

  private tieneDatos(linea: LineaForm): boolean {
    const { varianteId, cantidadRemito, cantidadRecibida } = linea.getRawValue();
    return varianteId !== null || !!cantidadRemito || !!cantidadRecibida;
  }

  // --- Vista de las líneas -------------------------------------------------------------------
  private vistaDe(
    control: LineaForm,
    item: ItemCargado,
    datos: DatosItem,
    continuacion: boolean,
    empiezaGrupo: boolean,
  ): VistaLinea {
    const propias = this.lineasDe(item.item);
    const esPrincipal = principalDe(propias, (l) => l.controls.estadoProducto.value) === control;
    const valores = control.getRawValue();
    const noConforme = valores.estadoProducto !== 'CONFORME';
    const reglas = this.reglasDe(control, item, datos, esPrincipal);
    const ocupados = propias
      .filter((l) => l !== control)
      .map((l) => l.controls.estadoProducto.value);
    return {
      control,
      datos,
      grupo: empiezaGrupo ? this.grupoDe(datos.ordenId) : null,
      continuacion,
      fija: datos.ordenId !== null,
      paraResolver: noConforme,
      avisos: this.avisosDe(control, item, datos, esPrincipal),
      reglas,
      acciones: this.accionesDe(control, propias.length),
      estados: ESTADOS_PRODUCTO.map((valor) => ({
        valor,
        texto: ESTADO_PRODUCTO[valor].texto,
        ocupado: ocupados.includes(valor),
      })),
    };
  }

  private grupoDe(ordenId: number | null): GrupoLineas {
    if (ordenId === null) {
      return this.conOrdenes()
        ? { titulo: 'Fuera de las órdenes', meta: 'Variantes que no figuran en ellas' }
        : { titulo: 'Sin orden de compra', meta: null };
    }
    if (this.contraFacturas()) {
      const facturas = this.facturasElegidas().filter((f) => f.ordenId === ordenId);
      return {
        titulo: facturas[0]?.numeroOrden ?? '',
        meta: facturas.map((f) => f.denominacion).join(', '),
      };
    }
    const orden = this.ordenes().get(ordenId);
    if (!orden) return { titulo: '', meta: null };
    const pendientes = lineasPendientes(orden);
    return {
      titulo: orden.numeroOrden,
      meta: `Emitida el ${fecha.transform(orden.fechaEmision)}; ${cantidad(pendientes, 'línea pendiente', 'líneas pendientes')}`,
    };
  }

  /** Reglas entre campos que la línea no cumple. Las que faltan completar se muestran al tocar el campo o al registrar. */
  private reglasDe(
    control: LineaForm,
    item: ItemCargado,
    datos: DatosItem,
    esPrincipal: boolean,
  ): VistaLinea['reglas'] {
    const { cantidadRemito, cantidadRecibida, estadoProducto, observacion } = control.getRawValue();
    const reglas: VistaLinea['reglas'] = {};
    const visible = (campo: CampoLinea) => this.enviado() || control.controls[campo].touched;
    if (cantidadRemito === 0 && cantidadRecibida === 0 && visible('cantidadRecibida')) {
      reglas.cantidadRecibida = 'Mayor que 0.';
    } else if (esPrincipal && item.completo && sobranteNoAdmitido(item, datos)) {
      reglas.cantidadRecibida = 'Supera lo admitido.';
    }
    if (estadoProducto !== 'CONFORME' && !observacion.trim() && visible('observacion')) {
      reglas.observacion = 'Obligatoria en una línea no conforme.';
    }
    return reglas;
  }

  private avisosDe(
    control: LineaForm,
    item: ItemCargado,
    datos: DatosItem,
    esPrincipal: boolean,
  ): AvisoLinea[] {
    const avisos: AvisoLinea[] = [];
    for (const campo of [
      'cantidadRemito',
      'cantidadRecibida',
      'estadoProducto',
      'observacion',
    ] as const) {
      const servidor = control.controls[campo].errors?.['servidor'] as string | undefined;
      if (servidor) avisos.push({ texto: textoDeError(servidor), tono: 'error' });
    }
    if (control.controls.estadoProducto.value !== 'CONFORME') {
      avisos.push({ texto: 'Para resolver', tono: 'adv' });
    }
    if (!esPrincipal || !item.completo) return avisos;
    if (this.itemsSuperados().has(item.item)) {
      avisos.push({ texto: textoDeTolerancia(datos), tono: 'adv' });
    }
    if (sobranteNoAdmitido(item, datos)) {
      avisos.push({
        texto:
          datos.maximo === 0
            ? 'La cantidad recibida no puede superar la del remito: no hay una orden que admita más unidades'
            : `La cantidad recibida supera la del remito y el máximo de la orden, de ${datos.maximo.toLocaleString('es-AR')}`,
        tono: 'error',
      });
    }
    if (item.faltante > 0) {
      const verbo = item.faltante === 1 ? 'Falta' : 'Faltan';
      avisos.push({
        texto: `${verbo} ${item.faltante.toLocaleString('es-AR')} según el remito`,
        tono: 'adv',
      });
    }
    if (this.contraFacturas()) return [...avisos, ...this.avisosDeFacturas(item, datos)];
    const queda = datos.pendiente - item.consumo;
    if (datos.lineaOrdenId !== null && queda > 0) {
      avisos.push({
        texto:
          queda === 1
            ? 'Queda 1 pendiente en la orden'
            : `Quedan ${queda.toLocaleString('es-AR')} pendientes en la orden`,
        tono: 'neutro',
      });
    }
    return avisos;
  }

  /** Diferencias entre lo que declara el remito y lo que esperan las facturas: no requieren aprobación. */
  private avisosDeFacturas(item: ItemCargado, datos: DatosItem): AvisoLinea[] {
    const diferencia = item.remito - datos.pendiente;
    if (diferencia === 0) return [];
    const unidades = cantidad(Math.abs(diferencia), 'unidad', 'unidades');
    return [
      {
        texto:
          diferencia > 0
            ? `El remito declara ${unidades} más que las facturas, que esperan la factura que las cubra`
            : `Las facturas quedan a la espera de ${unidades}`,
        tono: 'neutro',
      },
    ];
  }

  private accionesDe(control: LineaForm, lineasDelItem: number): AccionMenu[] {
    return [
      {
        etiqueta: 'Dividir por estado',
        deshabilitada:
          lineasDelItem >= ESTADOS_PRODUCTO.length || this.lineas.length >= LINEAS_MAXIMAS,
        alHacer: () => this.dividir(control.controls.item.value),
      },
      { etiqueta: 'Quitar línea', peligro: true, alHacer: () => this.quitarLinea(control) },
    ];
  }

  // --- Registro ----------------------------------------------------------------------------
  protected registrar(): void {
    this.enviado.set(true);
    this.errorAccion.set(null);
    if (this.guardando()) return;
    if (this.form.invalid || this.estado().some((s) => (s.errores ?? 0) > 0)) {
      this.form.markAllAsTouched();
      this.ficha()?.enfocarPrimerError();
      return;
    }
    // Sin el permiso, el aviso explica por qué la recepción no se registra
    if (this.superadas() > 0 && !this.puedeAprobar()) {
      this.mostrarAvisoTolerancia();
      return;
    }

    const valores = this.form.getRawValue();
    const archivo = this.archivo();
    this.guardando.set(true);
    this.api
      .registrar({
        proveedorId: valores.proveedorId as number,
        numeroRemito: valores.numeroRemito.trim(),
        fechaRecepcion: valores.fechaRecepcion,
        observaciones: valores.observaciones.trim() || null,
        ordenIds: valores.ordenIds,
        facturaIds: valores.facturaIds,
        lineas: valores.lineas.map((l) => ({
          lineaOrdenId: l.lineaOrdenId,
          varianteId: l.varianteId as number,
          cantidadRemito: l.cantidadRemito as number,
          cantidadRecibida: l.cantidadRecibida as number,
          estadoProducto: l.estadoProducto,
          observacion: l.observacion.trim() || null,
        })),
        motivoAprobacion: this.superadas() > 0 ? valores.motivoAprobacion.trim() : null,
      })
      .pipe(
        // El remito se adjunta a la recepción ya guardada: si falla, la recepción queda registrada
        switchMap((recepcion) =>
          archivo
            ? this.api.adjuntarRemito(recepcion.id, archivo).pipe(
                map(() => ({ recepcion, errorRemito: null })),
                catchError((error: unknown) => of({ recepcion, errorRemito: codigoDe(error) })),
              )
            : of({ recepcion, errorRemito: null }),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ recepcion, errorRemito }) => {
          if (errorRemito === null) this.toasts.exito('Recepción registrada.');
          else {
            this.toasts.error(
              `Recepción registrada sin el remito escaneado. ${textoDeError(errorRemito)} Puede adjuntarse desde la ficha.`,
            );
          }
          void this.router.navigate(['/inventario/recepciones', recepcion.id, 'ver']);
        },
        error: (error: unknown) => {
          this.guardando.set(false);
          this.mostrarRechazo(error);
        },
      });
  }

  /**
   * Muestra por qué la API no registró la recepción. Si otra recepción consumió parte de la orden mientras se cargaba
   * esta, el error trae el máximo actual de cada línea: se actualiza y el aviso de la tolerancia lo informa.
   */
  private mostrarRechazo(error: unknown): void {
    const excesos = error instanceof ApiError ? (error.excesos ?? []) : [];
    for (const { campo, maximo } of excesos) {
      const linea = this.lineas.at(Number(campo.split('.')[1]));
      if (!linea) continue;
      const item = linea.controls.item.value;
      const datos = this.datosDe(item);
      this.actualizarDatos(item, {
        ...datos,
        maximo,
        pendiente: Math.min(datos.pendiente, maximo),
      });
    }
    if (excesos.length > 0) {
      this.mostrarAvisoTolerancia();
      return;
    }
    // `ordenIds.0` y `facturaIds.0` corresponden a su selector, que es un solo control
    const campos = Object.fromEntries(
      Object.entries((error instanceof ApiError && error.campos) || {}).map(([campo, code]) => [
        /^(ordenIds|facturaIds)\./.test(campo) ? campo.split('.')[0]! : campo,
        code,
      ]),
    );
    if (applyServerErrors(this.form, { campos })) this.ficha()?.enfocarPrimerError();
    else this.errorAccion.set(textoDeError(codigoDe(error)));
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

  // --- Acciones de la ficha ----------------------------------------------------------------
  protected descargarRemito(): void {
    const recepcion = this.recepcion();
    if (!recepcion || this.moviendoRemito()) return;
    this.errorAccion.set(null);
    this.moviendoRemito.set(true);
    this.api
      .archivoRemito(recepcion.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (archivo) => {
          this.moviendoRemito.set(false);
          this.descargas.guardar(archivo, `remito-${recepcion.numeroRemito}`);
        },
        error: (error: unknown) => {
          this.moviendoRemito.set(false);
          this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  private adjuntarRemito(archivo: File): void {
    const recepcion = this.recepcion();
    if (!recepcion || this.moviendoRemito()) return;
    this.errorAccion.set(null);
    this.moviendoRemito.set(true);
    this.api
      .adjuntarRemito(recepcion.id, archivo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.moviendoRemito.set(false);
          this.toasts.exito('Remito adjuntado.');
          this.detalle.reload();
        },
        error: (error: unknown) => {
          this.moviendoRemito.set(false);
          this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }
}
