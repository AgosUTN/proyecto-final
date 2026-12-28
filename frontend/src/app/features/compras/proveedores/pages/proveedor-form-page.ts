import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from '@shared/forms/secciones';
import {
  bloquearEnLectura,
  esLectura,
  selloDeActivo,
  textoDias,
  modoFormulario,
} from '@shared/forms/lectura';
import { applyServerErrors } from '@shared/forms/server-errors';
import { validadorCuit } from '@shared/forms/validators/cuit';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  EstadoVacio,
  FichaIncrustable,
  FuenteReferencia,
  InputCampo,
  ModoFormulario,
  SeccionFormularioPanel,
  SeccionesFormulario,
  SelectorReferencia,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { CondicionPagoReferencia } from '../data-access/models/condicion-pago-opcion.dto';
import {
  MetodoPagoProveedor,
  ProveedorDetalleDto,
} from '../data-access/models/proveedor-detalle.dto';
import { CuentaCorrienteProveedor } from '../components/cuenta-corriente';
import { ProveedoresApi } from '../data-access/proveedores.api';
import {
  CondicionTributaria,
  OPCIONES_CONDICION_TRIBUTARIA,
  OPCIONES_METODO_PAGO,
} from '../data-access/textos';

type CampoProveedor =
  | 'razonSocial'
  | 'cuit'
  | 'condicionTributaria'
  | 'email'
  | 'telefono'
  | 'plazoEntregaDias'
  | 'montoMinimoCompra'
  | 'tasaInteresMoraAnual'
  | 'condicionPagoHabitualId'
  | 'metodosPago';

/** Pestañas del formulario, en orden, con los campos de cada una (para sus indicadores y el aviso de la barra). */
const SECCIONES: SeccionCampos<CampoProveedor>[] = [
  {
    id: 'identificacion',
    etiqueta: 'Identificación y contacto',
    campos: ['razonSocial', 'cuit', 'condicionTributaria', 'email', 'telefono'],
  },
  {
    id: 'condiciones-comerciales',
    etiqueta: 'Condiciones comerciales',
    campos: [
      'plazoEntregaDias',
      'montoMinimoCompra',
      'tasaInteresMoraAnual',
      'condicionPagoHabitualId',
      'metodosPago',
    ],
  },
];

// Mismos límites que los esquemas del backend (decisiones de implementación, PROVEEDOR)
/** CUIT con o sin guiones: 2, 8 y 1 dígitos. El duplicado lo informa el backend. */
const FORMATO_CUIT = /^\d{2}-?\d{8}-?\d$/;
const DIAS_MAXIMOS = 365;
/** Mayor importe que admite una columna DECIMAL(12,2). */
const MONTO_MAXIMO = 9_999_999_999.99;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Formulario único de un proveedor (patrón Formulario, mockup 03, con pestañas por sección): alta, edición, ficha en
 * solo lectura en su página (`:id/ver`, mockup 33) y ficha en un modal desde «Ver» (mockup 39).
 */
@Component({
  selector: 'app-proveedor-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    SeccionesFormulario,
    SeccionFormularioPanel,
    Campo,
    InputCampo,
    InputImporte,
    BarraAcciones,
    Boton,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
    ArsPipe,
    PorcentajePipe,
    SelectorReferencia,
    CuentaCorrienteProveedor,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proveedor-form-page.html',
})
export default class ProveedorFormPage implements FichaIncrustable {
  private readonly api = inject(ProveedoresApi);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Parámetro `:id` de la ruta; ausente en el alta. */
  readonly id = input<string>();
  /** `lectura` en `:id/ver` (dato de la ruta); `ficha` dentro del modal de «Ver». */
  readonly modo = input<ModoFormulario, ModoFormulario | undefined>('edicion', {
    transform: modoFormulario,
  });

  protected readonly lectura = computed(() => esLectura(this.modo()));
  protected readonly puedeEditar = computed(() => this.auth.puede('proveedores:gestionar'));
  /** Las condiciones de pago se consultan con `compras:gestionar`; sin él, la habitual se muestra sin cambios. */
  protected readonly eligeCondicion = computed(() => this.auth.puede('compras:gestionar'));

  protected readonly condiciones = OPCIONES_CONDICION_TRIBUTARIA;
  protected readonly metodos = OPCIONES_METODO_PAGO;
  protected readonly diasMaximos = DIAS_MAXIMOS;
  protected readonly textoDias = textoDias;

  protected readonly edicion = computed(() => this.id() !== undefined);
  protected readonly idProveedor = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  protected readonly detalle = httpResource<Respuesta<ProveedorDetalleDto>>(() => {
    const id = this.idProveedor();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  protected readonly proveedor = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly noEncontrado = computed(
    () =>
      this.edicion() &&
      (this.idProveedor() === null || codigoDe(this.detalle.error()) === 'NO_ENCONTRADO'),
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() && !this.noEncontrado()
      ? textoDeError(codigoDe(this.detalle.error()))
      : null,
  );
  protected readonly cargando = computed(() => this.edicion() && this.detalle.isLoading());

  readonly fichaTitulo = computed(() => this.proveedor()?.razonSocial ?? null);
  readonly fichaSello = computed(() => {
    const proveedor = this.proveedor();
    return proveedor ? selloDeActivo(proveedor.activo) : null;
  });

  protected readonly form = this.fb.group({
    razonSocial: ['', [Validators.required, Validators.maxLength(150)]],
    cuit: ['', [Validators.required, Validators.pattern(FORMATO_CUIT), validadorCuit]],
    condicionTributaria: this.fb.control<CondicionTributaria | null>(null, Validators.required),
    email: ['', [Validators.required, Validators.maxLength(254), Validators.email]],
    telefono: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(30)]],
    plazoEntregaDias: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(DIAS_MAXIMOS),
      Validators.pattern(/^\d+$/),
    ]),
    montoMinimoCompra: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(MONTO_MAXIMO),
      maxDecimales(2),
    ]),
    tasaInteresMoraAnual: this.fb.control<number | null>(0, [
      Validators.required,
      Validators.min(0),
      Validators.max(100),
      maxDecimales(2),
    ]),
    condicionPagoHabitualId: this.fb.control<number | null>(null),
    metodosPago: this.fb.control<MetodoPagoProveedor[]>([], Validators.required),
  });

  /** Condición de pago habitual: condiciones activas; se precarga en las órdenes de compra nuevas del proveedor. */
  protected readonly fuenteCondicion: FuenteReferencia<CondicionPagoReferencia> = {
    nombre: { singular: 'condición de pago', plural: 'condiciones de pago', femenino: true },
    clave: (c) => c.id,
    etiqueta: (c) => c.nombre,
    columnas: [
      { clave: 'nombre', encabezado: 'Nombre', principal: true, valor: (c) => c.nombre },
      {
        clave: 'cantidadCuotas',
        encabezado: 'Cuotas',
        alinear: 'fin',
        valor: (c) => c.cantidadCuotas,
      },
      {
        clave: 'diasPrimeraCuota',
        encabezado: 'Primera cuota',
        alinear: 'fin',
        valor: (c) => textoDias(c.diasPrimeraCuota),
      },
      {
        clave: 'diasEntreCuotas',
        encabezado: 'Entre cuotas',
        alinear: 'fin',
        secundaria: true,
        valor: (c) => (c.cantidadCuotas === 1 ? '—' : textoDias(c.diasEntreCuotas)),
      },
    ],
    buscar: (consulta) => this.api.buscarCondicionesPago(consulta),
    ficha: 'condicion-pago',
  };
  protected readonly condicionActual = computed(
    () => this.proveedor()?.condicionPagoHabitual ?? null,
  );

  /** Métodos de pago marcados, como signal para la plantilla. */
  private readonly seleccionMetodos = toSignal(this.form.controls.metodosPago.valueChanges, {
    initialValue: this.form.controls.metodosPago.value,
  });
  protected readonly metodosMarcados = computed(() => new Set(this.seleccionMetodos()));

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);
  private readonly estadoFormulario = estadoSecciones(this.form, SECCIONES, this.enviado);
  /** La cuenta corriente se consulta en la ficha del proveedor, no en su edición ni en el modal de «Ver». */
  protected readonly cuentaCorriente = computed(() =>
    this.modo() === 'lectura' && this.auth.puede('compras:gestionar') && this.proveedor()
      ? this.idProveedor()
      : null,
  );
  protected readonly estado = computed(() => [
    ...this.estadoFormulario(),
    ...(this.cuentaCorriente() !== null
      ? [{ id: 'cuenta-corriente', etiqueta: 'Cuenta corriente' }]
      : []),
  ]);
  private readonly ficha = viewChild(SeccionesFormulario);

  constructor() {
    bloquearEnLectura(this.form, this.lectura);
    nombrarMiga(() => (this.modo() === 'lectura' ? this.fichaTitulo() : null));
    effect(() => {
      const proveedor = this.proveedor();
      if (proveedor) {
        untracked(() =>
          this.form.reset({
            razonSocial: proveedor.razonSocial,
            cuit: formatearCuit(proveedor.cuit),
            condicionTributaria: proveedor.condicionTributaria,
            email: proveedor.email,
            telefono: proveedor.telefono,
            plazoEntregaDias: proveedor.plazoEntregaDias,
            montoMinimoCompra: proveedor.montoMinimoCompra,
            tasaInteresMoraAnual: proveedor.tasaInteresMoraAnual,
            condicionPagoHabitualId: proveedor.condicionPagoHabitual?.id ?? null,
            metodosPago: proveedor.metodosPago,
          }),
        );
      }
    });
  }

  protected titulo(): string {
    if (this.lectura()) return this.fichaTitulo() ?? 'Proveedor';
    return this.edicion() ? 'Editar proveedor' : 'Nuevo proveedor';
  }

  protected bajada(): string {
    const proveedor = this.proveedor();
    if (this.lectura()) {
      const cuit = proveedor ? `CUIT ${formatearCuit(proveedor.cuit)}. ` : '';
      return this.puedeEditar()
        ? `${cuit}Ficha en solo lectura: para modificarla, «Editar proveedor».`
        : `${cuit}Ficha en solo lectura.`;
    }
    return proveedor
      ? `${proveedor.razonSocial} · CUIT ${formatearCuit(proveedor.cuit)}. Los campos con * son obligatorios.`
      : 'Datos fiscales, contacto y condiciones comerciales del proveedor. Los campos con * son obligatorios.';
  }

  protected errorDe(campo: CampoProveedor): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    const errores = control.errors;
    if (campo === 'cuit' && errores?.['pattern'])
      return 'Ingresar los 11 dígitos del CUIT, con o sin guiones.';
    if (campo === 'metodosPago' && errores?.['required'])
      return 'Seleccionar al menos un método de pago.';
    if (campo === 'plazoEntregaDias' && errores?.['pattern'] && !errores['min'])
      return 'Ingresar una cantidad entera de días.';
    return textoDeValidacion(errores);
  }

  /** Marca o desmarca un método de pago, conservando el orden de la lista. */
  protected alternarMetodo(metodo: MetodoPagoProveedor, marcado: boolean): void {
    const actuales = new Set(this.seleccionMetodos());
    if (marcado) actuales.add(metodo);
    else actuales.delete(metodo);
    const control = this.form.controls.metodosPago;
    control.setValue(OPCIONES_METODO_PAGO.map(([m]) => m).filter((m) => actuales.has(m)));
    control.markAsTouched();
    control.markAsDirty();
  }

  /** Aviso de la barra de acciones: cuántos campos requieren corrección y en qué secciones. */
  protected aviso(): string | null {
    return avisoDeErrores(this.estado());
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
    const valores = this.form.getRawValue();
    // Los validadores garantizan los campos obligatorios
    const datos = {
      ...valores,
      condicionTributaria: valores.condicionTributaria as CondicionTributaria,
      plazoEntregaDias: valores.plazoEntregaDias as number,
      montoMinimoCompra: valores.montoMinimoCompra as number,
      tasaInteresMoraAnual: valores.tasaInteresMoraAnual as number,
    };
    const id = this.idProveedor();
    const solicitud = id ? this.api.actualizar(id, datos) : this.api.crear(datos);

    solicitud.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.toasts.exito(id ? 'Cambios guardados.' : 'Proveedor creado.');
        void this.router.navigate(['/compras/proveedores']);
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        if (applyServerErrors(this.form, error)) this.ficha()?.enfocarPrimerError();
        else this.errorAccion.set(textoDeError(codigoDe(error)));
      },
    });
  }
}
