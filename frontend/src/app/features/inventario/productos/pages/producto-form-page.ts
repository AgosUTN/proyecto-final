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
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, Subject, debounceTime, filter, startWith, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Can } from '@core/auth/can.directive';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { esLectura, selloDeActivo } from '@shared/forms/lectura';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from '@shared/forms/secciones';
import { applyServerErrors } from '@shared/forms/server-errors';
import {
  Alerta,
  Autocompletar,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  DialogoService,
  EstadoVacio,
  FichaIncrustable,
  Icono,
  InputCampo,
  ModoFormulario,
  OpcionAutocompletar,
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
import { CategoriaOpcionDto, ProveedorOpcionDto } from '../data-access/models/opciones.dto';
import {
  FotoDto,
  ProductoDetalleDto,
  VarianteDto,
} from '../data-access/models/producto-detalle.dto';
import { ProductosApi } from '../data-access/productos.api';
import { generarSku } from '../data-access/sku';

/** Proveedor asignado al producto. */
interface ProveedorAsignado {
  id: number;
  razonSocial: string;
}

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
  | 'pesoUnitario';

type CampoVariante = 'color' | 'material' | 'tamanio' | 'altoCm' | 'anchoCm' | 'largoCm';

const MAXIMO_VARIANTES = 50;
const MAXIMO_PROVEEDORES = 20;
const ESPERA_BUSQUEDA_MS = 300;

/** Mismo formato que valida el backend: letras y números, con guiones simples entre grupos. */
const FORMATO_CODIGO = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/;
const DOS_DECIMALES = /^\d+(\.\d{1,2})?$/;
const TRES_DECIMALES = /^\d+(\.\d{1,3})?$/;
const ENTERO = /^\d+$/;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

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
    Autocompletar,
    BarraAcciones,
    Boton,
    Icono,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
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
  readonly modo = input<ModoFormulario>('edicion');

  protected readonly maximoVariantes = MAXIMO_VARIANTES;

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

  protected readonly categorias = httpResource<Paginado<CategoriaOpcionDto>>(() =>
    this.api.categoriasHojaUrl(),
  );
  /** Categorías asignables; en la edición incluye la actual aunque haya dejado de ser asignable. */
  protected readonly opcionesCategoria = computed(() => {
    const lista = this.categorias.hasValue() ? this.categorias.value().datos : [];
    const producto = this.producto();
    if (producto && !lista.some((c) => c.id === producto.categoriaId)) {
      return [
        { id: producto.categoriaId, nombre: producto.categoria, padre: null, activo: false },
        ...lista,
      ];
    }
    return lista;
  });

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
    proveedorIds: this.fb.control<ProveedorAsignado[]>([], Validators.required),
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
  });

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
    if (!producto || total === null) return null;
    if (total === 0) return { tono: 'error' as const, texto: 'Sin stock' };
    if (total < producto.stockMinimo) return { tono: 'adv' as const, texto: 'Stock bajo' };
    return null;
  });
  protected readonly resumenStock = computed(() => {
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
    { initialValue: [] as ProveedorAsignado[] },
  );

  private readonly busquedaProveedor = new Subject<string>();
  private readonly resultadosProveedor = toSignal(
    this.busquedaProveedor.pipe(
      debounceTime(ESPERA_BUSQUEDA_MS),
      switchMap((q) => this.api.buscarProveedores(q)),
    ),
    { initialValue: [] as ProveedorOpcionDto[] },
  );
  /** Proveedores activos que coinciden con la búsqueda y todavía no están asignados. */
  protected readonly opcionesProveedor = computed<OpcionAutocompletar<ProveedorOpcionDto>[]>(() => {
    const asignados = new Set(this.proveedores().map((p) => p.id));
    return this.resultadosProveedor()
      .filter((p) => !asignados.has(p.id))
      .map((p) => ({ valor: p, etiqueta: p.razonSocial }));
  });
  /** Control del autocompletar: se vacía después de cada selección. */
  protected readonly proveedorBuscado = new FormControl<ProveedorOpcionDto | null>(null);

  /** RNS-STK-03: la variante principal tiene al menos una foto, condición para activar el producto. */
  protected readonly principalConFoto = computed(
    () => !!this.producto()?.variantes.some((v) => v.esPrincipal && v.fotos.length > 0),
  );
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
      id: 'variantes',
      etiqueta: 'Variantes',
      campos: [],
      contar: () =>
        this.erroresEnVariantes(['color', 'material', 'tamanio', 'altoCm', 'anchoCm', 'largoCm']) +
        this.variantes.controls.filter((g) => g.errors?.['servidor']).length,
    },
  ];

  /** Estado de cada sección: errores después del primer intento de guardar y cantidad de variantes. */
  protected readonly estado = estadoSecciones(this.form, this.secciones, this.enviado, () => ({
    variantes: this.valor().variantes?.length ?? 0,
  }));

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
      const bloqueado = this.lectura();
      untracked(() => (bloqueado ? this.form.disable() : this.form.enable()));
      untracked(() => this.ajustarModoEdicion());
    });
  }

  protected titulo(): string {
    if (!this.edicion()) return 'Nuevo producto';
    return this.lectura() ? (this.fichaTitulo() ?? 'Producto') : 'Editar producto';
  }

  protected bajada(): string {
    const producto = this.producto();
    if (producto) {
      const precio = producto.precioVigente
        ? `precio vigente ${formatearArs(producto.precioVigente.valor)}`
        : 'sin precio vigente';
      const stock = producto.variantes.reduce((suma, v) => suma + v.stockDisponible, 0);
      if (this.lectura()) {
        const ficha = this.puedeEditar()
          ? 'Ficha en solo lectura: para modificarla, «Editar producto».'
          : 'Ficha en solo lectura.';
        return `Código ${producto.codigoInterno} · ${precio} · stock total ${stock}. ${ficha}`;
      }
      return `${producto.nombre} · código ${producto.codigoInterno} · ${precio} · stock total ${stock}`;
    }
    return 'Datos generales, precio, costo y al menos una variante. El producto queda inactivo hasta su activación. Los campos con * son obligatorios.';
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

  protected buscarProveedor(q: string): void {
    this.busquedaProveedor.next(q);
  }

  protected asignarProveedor(opcion: OpcionAutocompletar<ProveedorOpcionDto>): void {
    const control = this.form.controls.proveedorIds;
    if (control.value.length >= MAXIMO_PROVEEDORES) return;
    control.setValue([
      ...control.value,
      { id: opcion.valor.id, razonSocial: opcion.valor.razonSocial },
    ]);
    control.markAsDirty();
    control.markAsTouched();
    queueMicrotask(() => this.proveedorBuscado.setValue(null));
  }

  protected quitarProveedor(id: number): void {
    const control = this.form.controls.proveedorIds;
    control.setValue(control.value.filter((p) => p.id !== id));
    control.markAsDirty();
    control.markAsTouched();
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
        mensaje: `El producto «${producto.nombre}» y sus variantes dejarán de venderse y publicarse. Puede volver a activarse.`,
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
    const comunes = {
      nombre: valor.nombre,
      descripcion: valor.descripcion,
      stockMinimo: Number(valor.stockMinimo),
      pesoUnitario: numeroONulo(valor.pesoUnitario),
      tamanioPorCapacidad: valor.tamanioPorCapacidad,
      categoriaId: valor.categoriaId as number,
      proveedorIds: valor.proveedorIds.map((p) => p.id),
    };
    const variantes = valor.variantes.map((v) => ({
      color: textoONulo(v.color),
      material: textoONulo(v.material),
      tamanio: textoONulo(v.tamanio),
      altoCm: numeroONulo(v.altoCm),
      anchoCm: numeroONulo(v.anchoCm),
      largoCm: numeroONulo(v.largoCm),
    }));
    const id = this.idProducto();
    const solicitud = id
      ? this.api.actualizar(id, {
          ...comunes,
          variantes: variantes.map((v, i) => {
            const idVariante = valor.variantes[i].id;
            return idVariante === null ? v : { id: idVariante, ...v };
          }),
        })
      : this.api.crear({
          ...comunes,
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

  /** En la edición, el código interno no cambia y el precio y el costo se registran con su vigencia. */
  private ajustarModoEdicion(): void {
    if (!this.edicion()) return;
    for (const campo of ['codigoInterno', 'precio', 'costo'] as const) {
      this.form.controls[campo].disable({ emitEvent: false });
    }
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
      proveedorIds: producto.proveedores,
      precio: producto.precioVigente?.valor ?? null,
      costo: producto.costoVigente?.valor ?? null,
      pesoUnitario: producto.pesoUnitario,
      tamanioPorCapacidad: producto.tamanioPorCapacidad,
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
    if (this.lectura()) this.form.disable();
    this.ajustarModoEdicion();
  }
}
