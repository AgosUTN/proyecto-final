import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  viewChild,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, filter, startWith, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Can } from '@core/auth/can.directive';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle, textoDeValidacion } from '@core/http/error-catalog';
import { estadoDePublicacion } from '@core/estados/estados';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Respuesta } from '@shared/data-access/api.types';
import { esLectura, selloDeActivo, modoFormulario } from '@shared/forms/lectura';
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
  FichaIncrustable,
  Icono,
  InputCampo,
  MenuAcciones,
  AccionMenu,
  ModoFormulario,
  OpcionSegmentado,
  SelectorReferencia,
  Segmentado,
  SeccionFormularioPanel,
  SeccionesFormulario,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { abrirFotosVariante } from '../components/fotos-drawer';
import { FOTO_TAMANIO_MAXIMO, TIPOS_FOTO } from '../components/fotos-variante';
import { abrirHistorialVigencias } from '../components/historial-vigencias';
import { abrirRegistrarVigencia, TipoVigencia } from '../components/registrar-vigencia';
import { CategoriaOpcionDto, ToleranciasGeneralesDto } from '../data-access/models/opciones.dto';
import {
  FotoDto,
  ProductoDetalleDto,
  PublicacionTiendaDto,
  VarianteDto,
} from '../data-access/models/producto-detalle.dto';
import { TipoProducto } from '../data-access/models/producto-fila.dto';
import { ProductosApi } from '../data-access/productos.api';
import {
  ProveedorReferencia,
  fuenteCategoriasHoja,
  fuenteProveedores,
} from '../data-access/referencias';
import { generarSku } from '../data-access/sku';

type GrupoVariante = FormGroup<{
  id: FormControl<number | null>;
  esPrincipal: FormControl<boolean>;
  color: FormControl<string>;
  material: FormControl<string>;
  tamanio: FormControl<string>;
  altoCm: FormControl<number | null>;
  anchoCm: FormControl<number | null>;
  largoCm: FormControl<number | null>;
}>;

type CampoProducto =
  | 'nombre'
  | 'codigoInterno'
  | 'categoriaId'
  | 'descripcion'
  | 'stockMinimo'
  | 'proveedorIds'
  | 'precio'
  | 'costo'
  | 'variantes'
  | 'pesoUnitario'
  | 'toleranciaPrecioPorcentaje'
  | 'toleranciaCantidadPorcentaje';

type CampoVariante = 'color' | 'material' | 'tamanio' | 'altoCm' | 'anchoCm' | 'largoCm';

const MAXIMO_VARIANTES = 50;
const MAXIMO_PROVEEDORES = 20;

/** Mismo formato que valida el backend: letras y números, con guiones simples entre grupos. */
const FORMATO_CODIGO = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/;
const DOS_DECIMALES = /^\d+(\.\d{1,2})?$/;
const TRES_DECIMALES = /^\d+(\.\d{1,3})?$/;
const ENTERO = /^\d+$/;

/** Tolerancia de compra propia: de 0 a 100 con hasta dos decimales, igual que en el backend. */
const VALIDADORES_TOLERANCIA = [
  Validators.required,
  Validators.min(0),
  Validators.max(100),
  maxDecimales(2),
];

const PORCENTAJE = new PorcentajePipe();

/** Porcentaje de una tolerancia, con hasta dos decimales: `2,5 %`. */
function textoPorcentaje(valor: number | null | undefined): string {
  return PORCENTAJE.transform(valor ?? 0, 2);
}

/** Enumeración con «y» antes del último elemento: «el precio de venta y el peso embalado». */
function enumerar(partes: string[]): string {
  return partes.length <= 1
    ? (partes[0] ?? '')
    : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
}

const OPCIONES_TIPO: OpcionSegmentado<TipoProducto>[] = [
  { valor: 'BIEN', etiqueta: 'Bien' },
  { valor: 'SERVICIO', etiqueta: 'Servicio' },
];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

function textoDeErrorConDetalleDe(error: unknown): string {
  return error instanceof ApiError
    ? textoDeErrorConDetalle(error.code, error.detalle)
    : textoDeError('');
}

/** Listado de la integración con Tiendanube, donde se envían los productos agregados. */
const RUTA_INTEGRACION = '/config/integraciones/tiendanube';

/** Texto vacío como `null`, igual que lo guarda el backend. */
function textoONulo(valor: string): string | null {
  const limpio = valor.trim();
  return limpio ? limpio : null;
}

/** Valor numérico de un campo opcional: vacío, `null`. */
function numeroONulo(valor: number | null): number | null {
  return valor === null || (valor as unknown) === '' ? null : Number(valor);
}

/**
 * Formulario único de alta y edición de un producto con sus variantes (patrón Formulario, mockups 21 a 25). El alta
 * registra el precio y el costo iniciales; en la edición se cambian con su fecha de vigencia, para conservar el
 * historial. Sin `productos:editar`, la pantalla muestra los datos sin permitir cambios.
 *
 * El tipo se elige en el alta y no se modifica. Un servicio (decisiones de implementación, PRODUCTO) tiene una sola
 * variante sin atributos ni medidas, no genera stock y no tiene precio de venta: el formulario oculta esos datos.
 */
@Component({
  selector: 'app-producto-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Can,
    Cabecera,
    SeccionesFormulario,
    SeccionFormularioPanel,
    Campo,
    InputCampo,
    InputImporte,
    SelectorReferencia,
    BarraAcciones,
    Boton,
    Icono,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
    Segmentado,
    MenuAcciones,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './producto-form-page.html',
  styleUrl: './producto-form-page.scss',
})
export default class ProductoFormPage implements FichaIncrustable {
  private readonly api = inject(ProductosApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly dialogo = inject(DialogoService);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Parámetro `:id` de la ruta; ausente en el alta. */
  readonly id = input<string>();
  /** `lectura` en `:id/ver` (dato de la ruta); `ficha` dentro del modal de «Ver». */
  readonly modo = input<ModoFormulario, ModoFormulario | undefined>('edicion', {
    transform: modoFormulario,
  });

  protected readonly maximoVariantes = MAXIMO_VARIANTES;
  protected readonly opcionesTipo = OPCIONES_TIPO;

  protected readonly edicion = computed(() => this.id() !== undefined);
  protected readonly puedeEditar = computed(() => this.auth.puede('productos:editar'));
  /** Solo lectura en `:id/ver`, en la ficha y, sin `productos:editar`, también en `:id` (mismo formulario). */
  protected readonly lectura = computed(() => esLectura(this.modo()) || !this.puedeEditar());
  protected readonly puedeVerStock = computed(() => this.auth.puede('stock:leer'));

  /** Variante guardada que corresponde a una fila del formulario, con su stock y sus fotos. */
  protected varianteGuardada(varianteId: number | null): VarianteDto | null {
    if (varianteId === null) return null;
    return this.producto()?.variantes.find((v) => v.id === varianteId) ?? null;
  }
  protected readonly idProducto = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  protected readonly detalle = httpResource<Respuesta<ProductoDetalleDto>>(() => {
    const id = this.idProducto();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  /** Producto en edición. Se reemplaza con la respuesta de cada registro de precio o costo. */
  protected readonly producto = signal<ProductoDetalleDto | null>(null);

  /** Integraciones del producto: solo para un bien guardado, fuera de la ficha en un modal. Los servicios no se publican. */
  protected readonly muestraTienda = computed(
    () => this.modo() !== 'ficha' && this.producto()?.tipo === 'BIEN',
  );
  private readonly idPublicable = computed(() => (this.muestraTienda() ? this.idProducto() : null));
  protected readonly publicacion = httpResource<Respuesta<PublicacionTiendaDto>>(() => {
    const id = this.idPublicable();
    return id ? this.api.publicacionUrl(id) : undefined;
  });
  /** Publicación con su estado (nulo si no está agregado a la integración); `undefined` mientras no se consultó. */
  protected readonly publicacionTienda = computed(() =>
    this.publicacion.hasValue() ? this.publicacion.value().datos : undefined,
  );
  protected readonly cambiandoIntegracion = signal(false);
  /** Botón «Agregar a integración»: con permiso de edición, fuera de la ficha en solo lectura. */
  protected readonly muestraIntegracion = computed(
    () => this.muestraTienda() && !this.lectura() && this.publicacionTienda() !== undefined,
  );
  /** Opciones del menú «Agregar a integración» (mockups 135 a 137). */
  protected readonly opcionesIntegracion = computed<AccionMenu[]>(() => {
    const publicacion = this.publicacionTienda();
    if (!publicacion?.estado)
      return [
        {
          etiqueta: 'Tiendanube',
          detalle: 'Tienda online: catálogo, precio y stock',
          marcada: false,
          alHacer: () => this.agregarATiendanube(),
        },
      ];
    return [
      {
        etiqueta: 'Tiendanube',
        sello: estadoDePublicacion(publicacion.estado, publicacion.pendiente),
        detalle: publicacion.fechaAgregado
          ? `Agregado el ${new FechaPipe().transform(publicacion.fechaAgregado)}`
          : undefined,
        marcada: true,
        alHacer: () => void this.router.navigate([RUTA_INTEGRACION]),
      },
      {
        etiqueta: 'Ver en Integraciones',
        separada: true,
        alHacer: () => void this.router.navigate([RUTA_INTEGRACION]),
      },
      { etiqueta: 'Quitar de Tiendanube', peligro: true, alHacer: () => this.quitarDeTiendanube() },
    ];
  });

  /** Tipo elegido en el alta. En la edición rige el del producto guardado, que no se modifica. */
  private readonly tipoAlta = signal<TipoProducto>('BIEN');
  /**
   * Opción marcada en el segmentado del alta. Se adelanta al tipo mientras se confirma el descarte de los datos de un
   * bien, y vuelve atrás si no se confirma.
   */
  protected readonly tipoElegido = signal<TipoProducto>('BIEN');
  protected readonly tipo = computed<TipoProducto>(() => this.producto()?.tipo ?? this.tipoAlta());
  protected readonly esServicio = computed(() => this.tipo() === 'SERVICIO');
  protected readonly noEncontrado = computed(
    () =>
      this.edicion() &&
      (this.idProducto() === null || codigoDe(this.detalle.error()) === 'NO_ENCONTRADO'),
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() && !this.noEncontrado()
      ? textoDeError(codigoDe(this.detalle.error()))
      : null,
  );
  protected readonly cargando = computed(() => this.edicion() && this.detalle.isLoading());

  readonly fichaTitulo = computed(() => this.producto()?.nombre ?? null);
  readonly fichaSello = computed(() => {
    const producto = this.producto();
    return producto ? selloDeActivo(producto.activo) : null;
  });

  /** Categoría: solo las activas sin subcategorías; en la edición el campo muestra la actual aunque ya no lo sea. */
  protected readonly fuenteCategoria = fuenteCategoriasHoja(this.api);
  protected readonly categoriaActual = computed<CategoriaOpcionDto | null>(() => {
    const producto = this.producto();
    return producto
      ? { id: producto.categoriaId, nombre: producto.categoria, padre: null, activo: true }
      : null;
  });

  /** Proveedores del producto: al menos uno y hasta `MAXIMO_PROVEEDORES`. */
  protected readonly fuenteProveedor = fuenteProveedores(this.api);
  protected readonly maximoProveedores = MAXIMO_PROVEEDORES;
  protected readonly proveedoresActuales = computed<ProveedorReferencia[]>(
    () => this.producto()?.proveedores ?? [],
  );

  protected readonly form = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(150)]],
    codigoInterno: [
      '',
      [Validators.required, Validators.maxLength(20), Validators.pattern(FORMATO_CODIGO)],
    ],
    categoriaId: this.fb.control<number | null>(null, Validators.required),
    descripcion: ['', [Validators.required, Validators.maxLength(2000)]],
    stockMinimo: this.fb.control<number | null>(0, [
      Validators.required,
      Validators.min(0),
      Validators.max(1_000_000),
      Validators.pattern(ENTERO),
    ]),
    proveedorIds: this.fb.control<number[]>([], Validators.required),
    precio: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0.01),
      Validators.pattern(DOS_DECIMALES),
    ]),
    costo: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0.01),
      Validators.pattern(DOS_DECIMALES),
    ]),
    pesoUnitario: this.fb.control<number | null>(null, [
      Validators.min(0.001),
      Validators.max(99999.999),
      Validators.pattern(TRES_DECIMALES),
    ]),
    tamanioPorCapacidad: [false],
    variantes: this.fb.array<GrupoVariante>([], Validators.required),
    usaToleranciaBase: [true],
    toleranciaPrecioPorcentaje: this.fb.control<number | null>(null, VALIDADORES_TOLERANCIA),
    toleranciaCantidadPorcentaje: this.fb.control<number | null>(null, VALIDADORES_TOLERANCIA),
  });

  /** Si rigen las tolerancias generales. Se lee del control para que valga también en solo lectura. */
  protected readonly usaBase = toSignal(
    this.form.controls.usaToleranciaBase.valueChanges.pipe(
      startWith(this.form.controls.usaToleranciaBase.value),
    ),
    { initialValue: true },
  );

  /**
   * Tolerancias generales, solo cuando rigen para el producto. Las consulta quien tiene `productos:leer` o
   * `parametros:editar`; sin ellas, o si la consulta falla, el formulario lo explica sin mostrar los valores.
   */
  private readonly puedeVerGenerales = computed(
    () => this.auth.puede('productos:leer') || this.auth.puede('parametros:editar'),
  );
  private readonly generales = httpResource<Respuesta<ToleranciasGeneralesDto>>(() =>
    this.usaBase() && this.puedeVerGenerales() ? this.api.toleranciasGeneralesUrl : undefined,
  );
  private readonly valoresGenerales = computed(() =>
    this.generales.hasValue() ? this.generales.value().datos : null,
  );

  protected get variantes(): FormArray<GrupoVariante> {
    return this.form.controls.variantes;
  }

  /** Valor del formulario como signal, para la vista previa del SKU y el margen. */
  private readonly valor = toSignal(
    this.form.valueChanges.pipe(startWith(this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  /** RNS-STK-11 a 14: vista previa del SKU de cada variante; la definitiva la genera el sistema al guardar. */
  protected readonly skus = computed(() => {
    const valor = this.valor();
    const codigo = this.producto()?.codigoInterno ?? valor.codigoInterno ?? '';
    return (valor.variantes ?? []).map((v) =>
      codigo.trim() ? generarSku(codigo, v, !!valor.tamanioPorCapacidad) : null,
    );
  });

  /** Margen sobre el precio de venta, con el precio y el costo vigentes o los del alta. */
  protected readonly margen = computed(() => {
    if (this.esServicio()) return null;
    const producto = this.producto();
    const valor = this.valor();
    const precio = producto ? producto.precioVigente?.valor : Number(valor.precio);
    const costo = producto ? producto.costoVigente?.valor : Number(valor.costo);
    return precio && costo && precio > 0 ? (precio - costo) / precio : null;
  });
  protected readonly textoMargen = computed(() => {
    const margen = this.margen();
    return margen === null
      ? null
      : (margen * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' %';
  });

  /** Unidades disponibles del producto, sumando sus variantes guardadas. */
  private readonly stockTotal = computed(
    () => this.producto()?.variantes.reduce((suma, v) => suma + v.stockDisponible, 0) ?? null,
  );
  /** Nivel del producto con el mismo criterio que la consulta de stock: sin unidades o bajo su mínimo. */
  protected readonly nivelProducto = computed(() => {
    const producto = this.producto();
    const total = this.stockTotal();
    if (!producto || total === null || this.esServicio()) return null;
    if (total === 0) return { tono: 'error' as const, texto: 'Sin stock' };
    if (total < producto.stockMinimo) return { tono: 'adv' as const, texto: 'Stock bajo' };
    return null;
  });
  protected readonly resumenStock = computed(() => {
    if (this.esServicio()) return 'No genera stock.';
    const producto = this.producto();
    const total = this.stockTotal();
    if (!producto || total === null) return null;
    const unidades = total === 1 ? '1 unidad disponible' : `${total} unidades disponibles`;
    return `${unidades}; el mínimo del producto es ${producto.stockMinimo}.`;
  });

  protected readonly proveedores = toSignal(
    this.form.controls.proveedorIds.valueChanges.pipe(
      startWith(this.form.controls.proveedorIds.value),
    ),
    { initialValue: [] as number[] },
  );

  /** RNS-STK-03: la variante principal tiene al menos una foto, condición para activar el producto. */
  protected readonly principalConFoto = computed(
    () => !!this.producto()?.variantes.some((v) => v.esPrincipal && v.fotos.length > 0),
  );
  /** Un servicio se activa sin fotos (decisiones de implementación, PRODUCTO). */
  protected readonly puedeActivar = computed(() => this.esServicio() || this.principalConFoto());
  /** Variante con una operación de fotos en curso. */
  protected readonly varianteOcupada = signal<number | null>(null);
  protected readonly cambiandoEstado = signal(false);

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  /**
   * Secciones del formulario, en orden, con los campos de cada una. En escritorio y tablet se ven todas a la vez; en
   * teléfono, una por pestaña.
   */
  private readonly secciones: SeccionCampos<CampoProducto>[] = [
    {
      id: 'datos-generales',
      etiqueta: 'Datos generales',
      campos: [
        'nombre',
        'codigoInterno',
        'categoriaId',
        'stockMinimo',
        'pesoUnitario',
        'descripcion',
      ],
    },
    { id: 'precio', etiqueta: 'Precio y proveedores', campos: ['precio', 'costo', 'proveedorIds'] },
    {
      id: 'tolerancias',
      etiqueta: 'Tolerancias',
      campos: ['toleranciaPrecioPorcentaje', 'toleranciaCantidadPorcentaje'],
    },
    {
      id: 'variantes',
      etiqueta: 'Variantes',
      campos: [],
      contar: () =>
        this.erroresEnVariantes(['color', 'material', 'tamanio', 'altoCm', 'anchoCm', 'largoCm']) +
        this.variantes.controls.filter((g) => g.errors?.['servidor']).length,
    },
  ];

  /** Estado de cada sección: errores después del primer intento de guardar y cantidad de variantes. */
  private readonly estadoBase = estadoSecciones(this.form, this.secciones, this.enviado, () => ({
    variantes: this.valor().variantes?.length ?? 0,
  }));
  /** Un servicio no tiene precio de venta y tiene una sola variante: las pestañas lo nombran así. */
  protected readonly estado = computed(() => {
    const servicio = this.esServicio();
    return this.estadoBase().map((s) => {
      if (!servicio) return s;
      if (s.id === 'precio') return { ...s, etiqueta: 'Costo y proveedores' };
      if (s.id === 'variantes') return { ...s, etiqueta: 'Variante' };
      return s;
    });
  });

  private readonly ficha = viewChild(SeccionesFormulario);

  constructor() {
    this.agregarVariante();
    nombrarMiga(() => this.producto()?.nombre ?? null);

    effect(() => {
      if (this.detalle.hasValue()) {
        const producto = this.detalle.value().datos;
        untracked(() => {
          this.producto.set(producto);
          this.cargarFormulario(producto);
        });
      }
    });

    effect(() => {
      this.lectura();
      this.esServicio();
      untracked(() => this.ajustarControles());
    });

    this.form.controls.usaToleranciaBase.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.ajustarControles());
  }

  protected titulo(): string {
    if (!this.edicion()) return 'Nuevo producto';
    return this.lectura() ? (this.fichaTitulo() ?? 'Producto') : 'Editar producto';
  }

  protected bajada(): string {
    const producto = this.producto();
    if (producto) {
      const servicio = producto.tipo === 'SERVICIO';
      const precio = servicio
        ? producto.costoVigente
          ? `servicio · costo vigente ${formatearArs(producto.costoVigente.valor)}`
          : 'servicio · sin costo vigente'
        : producto.precioVigente
          ? `precio vigente ${formatearArs(producto.precioVigente.valor)}`
          : 'sin precio vigente';
      const stock = servicio
        ? 'no genera stock'
        : `stock total ${producto.variantes.reduce((suma, v) => suma + v.stockDisponible, 0)}`;
      if (this.lectura()) {
        const ficha = this.puedeEditar()
          ? 'Ficha en solo lectura: para modificarla, «Editar producto».'
          : 'Ficha en solo lectura.';
        return `Código ${producto.codigoInterno} · ${precio} · ${stock}. ${ficha}`;
      }
      const tienda = this.textoTienda();
      return `${producto.nombre} · código ${producto.codigoInterno} · ${precio} · ${stock}${tienda ? ` · ${tienda}` : ''}`;
    }
    return this.esServicio()
      ? 'Datos generales, costo y proveedores. El servicio solo se usa en compras y queda inactivo hasta su activación. Los campos con * son obligatorios.'
      : 'Datos generales, precio, costo y al menos una variante. El producto queda inactivo hasta su activación. Los campos con * son obligatorios.';
  }

  /** Estado del producto en la integración con Tiendanube, para la bajada; `null` si no está agregado. */
  private textoTienda(): string | null {
    const publicacion = this.publicacionTienda();
    switch (publicacion?.estado) {
      case 'SIN_ENVIAR':
        return 'en Tiendanube, sin enviar';
      case 'PUBLICANDO':
        return 'publicándose en Tiendanube';
      case 'PUBLICADO':
        return publicacion.pendiente
          ? 'en Tiendanube, pendiente de envío'
          : 'publicado en Tiendanube';
      case 'OCULTO':
        return 'oculto en Tiendanube';
      case 'ERROR':
        return 'en Tiendanube, con error';
      case 'DESVINCULADO':
        return 'desvinculado de Tiendanube';
      default:
        return null;
    }
  }

  /** Texto del tipo en la edición y en la ficha, donde ya no se elige. */
  protected textoTipo(): string {
    return this.esServicio() ? 'Servicio' : 'Bien';
  }

  /**
   * Valor de una tolerancia que se muestra en solo lectura, o `null` si el campo se edita o no se muestra: la de
   * cantidad de un servicio, siempre 0; con las tolerancias generales, su valor («Generales: 2 %» en la ficha); y en la
   * ficha, la propia.
   */
  protected textoTolerancia(campo: 'precio' | 'cantidad'): string | null {
    if (campo === 'cantidad' && this.esServicio()) return textoPorcentaje(0);
    if (this.usaBase()) {
      const generales = this.valoresGenerales();
      const valor =
        campo === 'precio'
          ? generales?.toleranciaPrecioPorcentaje
          : generales?.toleranciaCantidadPorcentaje;
      if (!this.lectura()) return generales ? textoPorcentaje(valor) : null;
      return generales ? `Generales: ${textoPorcentaje(valor)}` : 'Generales';
    }
    if (!this.lectura()) return null;
    const control =
      campo === 'precio'
        ? this.form.controls.toleranciaPrecioPorcentaje
        : this.form.controls.toleranciaCantidadPorcentaje;
    return textoPorcentaje(control.value);
  }

  /** Ayuda de una tolerancia que se carga o se muestra en el formulario editable. */
  protected ayudaTolerancia(campo: 'precio' | 'cantidad'): string | null {
    if (this.lectura()) return null;
    if (campo === 'cantidad' && this.esServicio())
      return 'Un servicio no tiene tolerancia de cantidad.';
    if (this.usaBase()) return null;
    return campo === 'precio'
      ? 'Exceso admitido del precio facturado sobre el de la orden de compra.'
      : 'Exceso admitido de la cantidad recibida sobre la pedida.';
  }

  /**
   * Cambio de tipo en el alta. Pasar a servicio descarta los datos que un servicio no tiene; si ya se cargaron,
   * primero se pide confirmación.
   */
  protected elegirTipo(valor: string): void {
    const tipo = valor as TipoProducto;
    if (tipo === this.tipoAlta()) return;
    this.tipoElegido.set(tipo);
    const descartes = tipo === 'SERVICIO' ? this.datosDeBienCargados() : [];
    if (!descartes.length) {
      this.aplicarTipo(tipo);
      return;
    }
    this.dialogo
      .confirmar({
        titulo: 'Cambiar a servicio',
        mensaje: `Un servicio no tiene stock, precio de venta ni variantes adicionales. Se descartarán ${enumerar(descartes)}.`,
        accion: 'Cambiar a servicio',
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmado) =>
        confirmado ? this.aplicarTipo(tipo) : this.tipoElegido.set(this.tipoAlta()),
      );
  }

  protected errorDe(campo: CampoProducto): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    const errores = control.errors;
    if (campo === 'proveedorIds' && errores?.['required']) return 'Asignar al menos un proveedor.';
    if (campo === 'codigoInterno' && errores?.['pattern'])
      return 'Solo letras y números, con guiones entre grupos. Por ejemplo, CRI-0142.';
    if (campo === 'stockMinimo' && errores?.['pattern']) return 'Ingresar una cantidad entera.';
    if ((campo === 'precio' || campo === 'costo') && errores?.['pattern'])
      return 'Hasta dos decimales.';
    if (campo === 'pesoUnitario' && errores?.['pattern']) return 'Hasta tres decimales.';
    return textoDeValidacion(errores);
  }

  protected errorVariante(i: number, campo: CampoVariante): string | null {
    const control = this.variantes.at(i).controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['pattern']) return 'Hasta dos decimales.';
    return textoDeValidacion(control.errors);
  }

  /** Error de la fila (combinación o SKU repetido) que informa el backend. */
  protected errorFila(i: number): string | null {
    const servidor = this.variantes.at(i).errors?.['servidor'];
    return servidor ? textoDeError(servidor as string) : null;
  }

  /** Aviso de la barra de acciones: cuántos campos requieren corrección y en qué secciones. */
  protected aviso(): string | null {
    return avisoDeErrores(this.estado());
  }

  /** Campos inválidos y habilitados de las variantes, entre los indicados. */
  private erroresEnVariantes(campos: CampoVariante[]): number {
    return this.variantes.controls.reduce(
      (suma, grupo) =>
        suma + campos.filter((c) => grupo.controls[c].enabled && grupo.controls[c].invalid).length,
      0,
    );
  }

  protected agregarVariante(): void {
    const principal = this.variantes.length === 0;
    this.variantes.push(
      this.fb.group({
        id: this.fb.control<number | null>(null),
        esPrincipal: [principal],
        color: ['', Validators.maxLength(50)],
        material: ['', Validators.maxLength(50)],
        tamanio: ['', Validators.maxLength(50)],
        altoCm: this.medida(),
        anchoCm: this.medida(),
        largoCm: this.medida(),
      }),
    );
  }

  /** RNS-STK-02: la variante principal no se quita. */
  protected quitarVariante(i: number): void {
    if (this.variantes.at(i).controls.esPrincipal.value) return;
    this.variantes.removeAt(i);
    this.variantes.markAsDirty();
  }

  protected registrar(tipo: TipoVigencia): void {
    const producto = this.producto();
    if (!producto) return;
    this.errorAccion.set(null);
    abrirRegistrarVigencia(this.dialogo, {
      tipo,
      producto: producto.nombre,
      vigente: tipo === 'precio' ? producto.precioVigente : producto.costoVigente,
      registrar: (registro) =>
        tipo === 'precio'
          ? this.api.registrarPrecio(producto.id, registro)
          : this.api.registrarCosto(producto.id, registro),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((actualizado) => {
        this.producto.set(actualizado);
        this.toasts.exito(tipo === 'precio' ? 'Precio registrado.' : 'Costo registrado.');
      });
  }

  /** Agrega el producto a la integración con Tiendanube: queda «Sin enviar» hasta que se actualiza desde Integraciones. */
  private agregarATiendanube(): void {
    const producto = this.producto();
    if (!producto || this.cambiandoIntegracion()) return;
    this.cambiandoIntegracion.set(true);
    this.errorAccion.set(null);
    this.api
      .agregarAIntegracion([producto.id])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ omitidos }) => {
          this.cambiandoIntegracion.set(false);
          this.publicacion.reload();
          if (omitidos.length) {
            this.errorAccion.set(omitidos[0].motivo);
            return;
          }
          this.toasts.exito(
            'Producto agregado a Tiendanube. Se publica al actualizarlo desde Integraciones.',
            {
              etiqueta: 'Ir a Integraciones',
              alHacer: () => void this.router.navigate([RUTA_INTEGRACION]),
            },
          );
        },
        error: (error: unknown) => {
          this.cambiandoIntegracion.set(false);
          this.errorAccion.set(textoDeErrorConDetalleDe(error));
        },
      });
  }

  /** Quita el producto de la integración, después de confirmarlo; si estaba publicado, se elimina de Tiendanube. */
  private quitarDeTiendanube(): void {
    const producto = this.producto();
    const estado = this.publicacionTienda()?.estado;
    if (!producto || !estado) return;
    const publicado = estado !== 'SIN_ENVIAR' && estado !== 'DESVINCULADO';
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Quitar de Tiendanube',
        mensaje: publicado
          ? `«${producto.nombre}» deja de sincronizarse y se elimina de la tienda online. El producto se conserva en el sistema y puede agregarse nuevamente.`
          : `«${producto.nombre}» deja de estar agregado a la integración. El producto se conserva en el sistema y puede agregarse nuevamente.`,
        accion: 'Quitar de Tiendanube',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.cambiandoIntegracion.set(true);
          return this.api.quitarDeIntegracion(producto.id);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.cambiandoIntegracion.set(false);
          this.publicacion.reload();
          this.toasts.exito('Producto quitado de Tiendanube.');
        },
        error: (error: unknown) => {
          this.cambiandoIntegracion.set(false);
          this.errorAccion.set(textoDeErrorConDetalleDe(error));
        },
      });
  }

  /**
   * Activar o desactivar un producto publicado lo publica u oculta en la tienda después de confirmar el cambio, sin
   * demorarlo: la publicación se consulta de nuevo unos instantes después.
   */
  private recargarPublicacion(): void {
    if (!this.muestraTienda()) return;
    const temporizador = setTimeout(() => this.publicacion.reload(), 2000);
    this.destroyRef.onDestroy(() => clearTimeout(temporizador));
  }

  protected activar(): void {
    const producto = this.producto();
    if (!producto) return;
    this.cambiandoEstado.set(true);
    this.errorAccion.set(null);
    this.api
      .activar(producto.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (actualizado) => {
          this.cambiandoEstado.set(false);
          this.producto.set(actualizado);
          this.toasts.exito('Producto activado.');
          this.recargarPublicacion();
        },
        error: (error: unknown) => {
          this.cambiandoEstado.set(false);
          this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  protected desactivar(): void {
    const producto = this.producto();
    if (!producto) return;
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Desactivar producto',
        mensaje:
          producto.tipo === 'SERVICIO'
            ? `El servicio «${producto.nombre}» dejará de poder incluirse en las compras. Puede volver a activarse.`
            : `El producto «${producto.nombre}» y sus variantes dejarán de venderse y publicarse. Puede volver a activarse.`,
        accion: 'Desactivar producto',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.cambiandoEstado.set(true);
          return this.api.desactivar([producto.id]);
        }),
        switchMap(() => this.api.obtener(producto.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (actualizado) => {
          this.cambiandoEstado.set(false);
          this.producto.set(actualizado);
          this.toasts.exito('Producto desactivado.');
          this.recargarPublicacion();
        },
        error: (error: unknown) => {
          this.cambiandoEstado.set(false);
          this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  protected subirFoto(varianteId: number, archivo: File): void {
    const producto = this.producto();
    if (!producto) return;
    this.errorAccion.set(null);
    if (!TIPOS_FOTO.includes(archivo.type)) {
      this.errorAccion.set(textoDeError('PRODUCTO_FOTO_FORMATO'));
      return;
    }
    if (archivo.size > FOTO_TAMANIO_MAXIMO) {
      this.errorAccion.set('La foto supera el tamaño máximo de 5 MB.');
      return;
    }
    this.ejecutarFoto(
      varianteId,
      this.api.subirFoto(producto.id, varianteId, archivo),
      'Foto agregada.',
    );
  }

  protected ordenarFotos(varianteId: number, ids: number[]): void {
    const producto = this.producto();
    if (!producto) return;
    this.errorAccion.set(null);
    this.ejecutarFoto(
      varianteId,
      this.api.ordenarFotos(producto.id, varianteId, ids),
      'Orden de fotos guardado.',
    );
  }

  protected eliminarFoto(variante: VarianteDto, foto: FotoDto): void {
    const producto = this.producto();
    if (!producto) return;
    this.errorAccion.set(null);
    const desactiva = producto.activo && variante.esPrincipal && variante.fotos.length === 1;
    this.dialogo
      .confirmar({
        titulo: 'Eliminar foto',
        mensaje: desactiva
          ? 'Es la única foto de la variante principal: al eliminarla, el producto y sus variantes quedarán inactivos.'
          : `La foto ${foto.orden} de ${variante.codigoSku} se eliminará.`,
        accion: 'Eliminar foto',
        peligro: true,
      })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.ejecutarFoto(
          variante.id,
          this.api.eliminarFoto(producto.id, foto.id),
          desactiva ? 'Foto eliminada. El producto quedó inactivo.' : 'Foto eliminada.',
        ),
      );
  }

  /** Nombre accesible del acceso a las fotos de una variante. */
  protected etiquetaFotos(variante: VarianteDto): string {
    const cantidad = variante.fotos.length;
    const fotos = cantidad === 0 ? 'sin fotos' : cantidad === 1 ? '1 foto' : `${cantidad} fotos`;
    return `Fotos de ${variante.codigoSku}, ${fotos}`;
  }

  protected abrirFotos(varianteId: number): void {
    this.errorAccion.set(null);
    abrirFotosVariante(this.dialogo, {
      producto: this.producto,
      varianteId,
      editable: !this.lectura(),
      ocupada: this.varianteOcupada,
      error: this.errorAccion,
      subir: (id, archivo) => this.subirFoto(id, archivo),
      ordenar: (id, ids) => this.ordenarFotos(id, ids),
      eliminar: (variante, foto) => this.eliminarFoto(variante, foto),
    });
  }

  protected verHistorial(): void {
    const producto = this.producto();
    if (!producto) return;
    this.errorAccion.set(null);
    this.api
      .historial(producto.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (historial) =>
          abrirHistorialVigencias(this.dialogo, { producto: producto.nombre, historial }),
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }

  /** Ejecuta una operación de fotos de la variante y actualiza el producto con la respuesta. */
  private ejecutarFoto(
    varianteId: number,
    operacion: Observable<ProductoDetalleDto>,
    mensaje: string,
  ): void {
    this.varianteOcupada.set(varianteId);
    operacion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (actualizado) => {
        this.varianteOcupada.set(null);
        this.producto.set(actualizado);
        this.toasts.exito(mensaje);
      },
      error: (error: unknown) => {
        this.varianteOcupada.set(null);
        this.errorAccion.set(textoDeError(codigoDe(error)));
      },
    });
  }

  protected guardar(): void {
    this.enviado.set(true);
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      this.ficha()?.enfocarPrimerError();
      return;
    }

    this.guardando.set(true);
    this.errorAccion.set(null);
    const valor = this.form.getRawValue();
    const servicio = this.esServicio();
    // Con las tolerancias generales, las propias viajan en nulo; en un servicio, la de cantidad la fija el sistema en 0
    const tolerancia = (propia: number | null) =>
      valor.usaToleranciaBase ? null : numeroONulo(propia);
    const comunes = {
      nombre: valor.nombre,
      descripcion: valor.descripcion,
      categoriaId: valor.categoriaId as number,
      proveedorIds: valor.proveedorIds,
      usaToleranciaBase: valor.usaToleranciaBase,
      toleranciaPrecioPorcentaje: tolerancia(valor.toleranciaPrecioPorcentaje),
    };
    // Un servicio no tiene stock, peso ni tamaño por capacidad, y su única variante no tiene atributos ni medidas
    const deBien = {
      stockMinimo: servicio ? 0 : Number(valor.stockMinimo),
      pesoUnitario: servicio ? null : numeroONulo(valor.pesoUnitario),
      tamanioPorCapacidad: servicio ? false : valor.tamanioPorCapacidad,
      toleranciaCantidadPorcentaje: servicio
        ? null
        : tolerancia(valor.toleranciaCantidadPorcentaje),
    };
    const variantes = valor.variantes.map((v) => ({
      color: servicio ? null : textoONulo(v.color),
      material: servicio ? null : textoONulo(v.material),
      tamanio: servicio ? null : textoONulo(v.tamanio),
      altoCm: servicio ? null : numeroONulo(v.altoCm),
      anchoCm: servicio ? null : numeroONulo(v.anchoCm),
      largoCm: servicio ? null : numeroONulo(v.largoCm),
    }));
    const id = this.idProducto();
    const solicitud = id
      ? this.api.actualizar(id, {
          ...comunes,
          ...deBien,
          variantes: variantes.map((v, i) => {
            const idVariante = valor.variantes[i].id;
            return idVariante === null ? v : { id: idVariante, ...v };
          }),
        })
      : servicio
        ? this.api.crear({
            ...comunes,
            tipo: 'SERVICIO',
            codigoInterno: valor.codigoInterno,
            costo: Number(valor.costo),
          })
        : this.api.crear({
            ...comunes,
            ...deBien,
            tipo: 'BIEN',
            codigoInterno: valor.codigoInterno,
            precio: Number(valor.precio),
            costo: Number(valor.costo),
            variantes,
          });

    solicitud.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (producto) => {
        if (id) {
          this.toasts.exito('Cambios guardados.');
          void this.router.navigate(['/inventario/productos']);
        } else {
          // Las fotos se agregan desde la edición: el alta continúa ahí
          this.toasts.exito('Producto creado.');
          void this.router.navigate(['/inventario/productos', producto.id]);
        }
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        if (applyServerErrors(this.form, error)) this.ficha()?.enfocarPrimerError();
        else this.errorAccion.set(textoDeError(codigoDe(error)));
      },
    });
  }

  private medida(): FormControl<number | null> {
    return this.fb.control<number | null>(null, [
      Validators.min(0.01),
      Validators.max(9999.99),
      Validators.pattern(DOS_DECIMALES),
    ]);
  }

  /**
   * Habilita los controles que se editan según el modo, el tipo y las tolerancias: en solo lectura, ninguno; en la
   * edición, el código interno no cambia y el precio y el costo se registran con su vigencia; en un servicio, el stock,
   * el peso, el precio, los atributos de la variante y la tolerancia de cantidad son fijos; con las tolerancias
   * generales, las propias no se cargan. Sin eventos de los controles, para no volver a dispararse con el cambio de
   * `usaToleranciaBase`.
   */
  private ajustarControles(): void {
    if (this.lectura()) {
      this.form.disable({ emitEvent: false });
      this.form.updateValueAndValidity();
      return;
    }
    const c = this.form.controls;
    this.form.enable({ emitEvent: false });
    const fijos: AbstractControl[] = [];
    if (this.edicion()) fijos.push(c.codigoInterno, c.precio, c.costo);
    if (this.esServicio()) {
      fijos.push(
        c.precio,
        c.stockMinimo,
        c.pesoUnitario,
        c.tamanioPorCapacidad,
        c.toleranciaCantidadPorcentaje,
      );
      for (const grupo of this.variantes.controls) {
        const v = grupo.controls;
        fijos.push(v.color, v.material, v.tamanio, v.altoCm, v.anchoCm, v.largoCm);
      }
    }
    if (c.usaToleranciaBase.value) {
      fijos.push(c.toleranciaPrecioPorcentaje, c.toleranciaCantidadPorcentaje);
    }
    for (const control of fijos) control.disable({ emitEvent: false });
    this.form.updateValueAndValidity();
  }

  /** Datos de un bien cargados en el alta que se pierden al pasar a servicio. */
  private datosDeBienCargados(): string[] {
    const valor = this.form.getRawValue();
    const [principal, ...extra] = valor.variantes;
    const conDatos = (v: (typeof valor.variantes)[number]) =>
      [v.color, v.material, v.tamanio].some((t) => t.trim()) ||
      [v.altoCm, v.anchoCm, v.largoCm].some((m) => numeroONulo(m) !== null);
    const descartes: string[] = [];
    if (extra.length) {
      descartes.push(
        extra.length === 1 ? 'la variante adicional' : `las ${extra.length} variantes adicionales`,
      );
    }
    if (numeroONulo(valor.precio) !== null) descartes.push('el precio de venta');
    if (principal && conDatos(principal)) {
      descartes.push('los atributos y las medidas de la variante principal');
    }
    if (numeroONulo(valor.pesoUnitario) !== null) descartes.push('el peso embalado');
    if (numeroONulo(valor.stockMinimo) !== null && Number(valor.stockMinimo) !== 0) {
      descartes.push('el stock mínimo');
    }
    return descartes;
  }

  /** Aplica el tipo elegido en el alta: un servicio conserva solo la variante principal, sin atributos ni medidas. */
  private aplicarTipo(tipo: TipoProducto): void {
    this.tipoAlta.set(tipo);
    this.tipoElegido.set(tipo);
    if (tipo === 'SERVICIO') {
      while (this.variantes.length > 1) this.variantes.removeAt(this.variantes.length - 1);
      this.variantes.at(0).patchValue({
        color: '',
        material: '',
        tamanio: '',
        altoCm: null,
        anchoCm: null,
        largoCm: null,
      });
      this.form.patchValue({
        precio: null,
        stockMinimo: 0,
        pesoUnitario: null,
        tamanioPorCapacidad: false,
      });
    }
    this.ajustarControles();
  }

  private cargarFormulario(producto: ProductoDetalleDto): void {
    this.variantes.clear({ emitEvent: false });
    for (const _ of producto.variantes) this.agregarVariante();
    this.form.reset({
      nombre: producto.nombre,
      codigoInterno: producto.codigoInterno,
      categoriaId: producto.categoriaId,
      descripcion: producto.descripcion,
      stockMinimo: producto.stockMinimo,
      proveedorIds: producto.proveedores.map((p) => p.id),
      precio: producto.precioVigente?.valor ?? null,
      costo: producto.costoVigente?.valor ?? null,
      pesoUnitario: producto.pesoUnitario,
      tamanioPorCapacidad: producto.tamanioPorCapacidad,
      usaToleranciaBase: producto.usaToleranciaBase,
      toleranciaPrecioPorcentaje: producto.toleranciaPrecioPorcentaje,
      toleranciaCantidadPorcentaje: producto.toleranciaCantidadPorcentaje,
      variantes: producto.variantes.map((v) => ({
        id: v.id,
        esPrincipal: v.esPrincipal,
        color: v.color ?? '',
        material: v.material ?? '',
        tamanio: v.tamanio ?? '',
        altoCm: v.altoCm,
        anchoCm: v.anchoCm,
        largoCm: v.largoCm,
      })),
    });
    this.ajustarControles();
  }
}
