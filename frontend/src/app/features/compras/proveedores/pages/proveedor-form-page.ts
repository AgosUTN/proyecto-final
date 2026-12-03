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
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { applyServerErrors } from '@shared/forms/server-errors';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  EstadoVacio,
  InputCampo,
  Panel,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { ProveedorDetalleDto } from '../data-access/models/proveedor-detalle.dto';
import { ProveedoresApi } from '../data-access/proveedores.api';
import { CondicionTributaria, OPCIONES_CONDICION_TRIBUTARIA } from '../data-access/textos';

type CampoProveedor =
  | 'razonSocial'
  | 'cuit'
  | 'condicionTributaria'
  | 'email'
  | 'telefono'
  | 'plazoEntregaDias'
  | 'montoMinimoCompra'
  | 'metodosPago';

/** Secciones del formulario, para indicar dónde están los campos a corregir. */
const SECCIONES: { titulo: string; campos: CampoProveedor[] }[] = [
  { titulo: 'Datos fiscales', campos: ['razonSocial', 'cuit', 'condicionTributaria'] },
  { titulo: 'Contacto', campos: ['email', 'telefono'] },
  {
    titulo: 'Condiciones comerciales',
    campos: ['plazoEntregaDias', 'montoMinimoCompra', 'metodosPago'],
  },
];

// Mismos límites que los esquemas del backend (decisiones de implementación, PROVEEDOR)
/** CUIT con o sin guiones: 2, 8 y 1 dígitos. El dígito verificador y el duplicado los informa el backend. */
const FORMATO_CUIT = /^\d{2}-?\d{8}-?\d$/;
const DIAS_MAXIMOS = 365;
/** Mayor importe que admite una columna DECIMAL(12,2). */
const MONTO_MAXIMO = 9_999_999_999.99;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

function enumerar(elementos: string[]): string {
  return elementos.length > 1
    ? `${elementos.slice(0, -1).join(', ')} y ${elementos[elementos.length - 1]}`
    : elementos.join('');
}

/** Formulario único de alta y edición de un proveedor (patrón Formulario, mockup 03). */
@Component({
  selector: 'app-proveedor-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Panel,
    Campo,
    InputCampo,
    BarraAcciones,
    Boton,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proveedor-form-page.html',
  styleUrl: './proveedor-form-page.scss',
})
export default class ProveedorFormPage {
  private readonly api = inject(ProveedoresApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Parámetro `:id` de la ruta; ausente en el alta. */
  readonly id = input<string>();

  protected readonly condiciones = OPCIONES_CONDICION_TRIBUTARIA;
  protected readonly diasMaximos = DIAS_MAXIMOS;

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

  protected readonly form = this.fb.group({
    razonSocial: ['', [Validators.required, Validators.maxLength(150)]],
    cuit: ['', [Validators.required, Validators.pattern(FORMATO_CUIT)]],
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
    metodosPago: ['', [Validators.required, Validators.maxLength(255)]],
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  constructor() {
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
            metodosPago: proveedor.metodosPago,
          }),
        );
      }
    });
  }

  protected titulo(): string {
    return this.edicion() ? 'Editar proveedor' : 'Nuevo proveedor';
  }

  protected bajada(): string {
    const proveedor = this.proveedor();
    return proveedor
      ? `Datos de «${proveedor.razonSocial}». Los campos con * son obligatorios.`
      : 'Datos fiscales, contacto y condiciones comerciales del proveedor. Los campos con * son obligatorios.';
  }

  protected errorDe(campo: CampoProveedor): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    const errores = control.errors;
    if (campo === 'cuit' && errores?.['pattern'])
      return 'Ingresar los 11 dígitos del CUIT, con o sin guiones.';
    if (campo === 'plazoEntregaDias' && errores?.['pattern'] && !errores['min'])
      return 'Ingresar una cantidad entera de días.';
    return textoDeValidacion(errores);
  }

  protected aviso(): string | null {
    if (!this.enviado()) return null;
    const invalidos = SECCIONES.map((s) => ({
      titulo: s.titulo,
      cantidad: s.campos.filter((c) => this.form.controls[c].invalid).length,
    })).filter((s) => s.cantidad > 0);
    const total = invalidos.reduce((suma, s) => suma + s.cantidad, 0);
    if (total === 0) return null;
    const secciones = enumerar(invalidos.map((s) => s.titulo));
    return total === 1
      ? `1 campo requiere corrección en ${secciones}.`
      : `${total} campos requieren corrección en ${secciones}.`;
  }

  protected guardar(): void {
    this.enviado.set(true);
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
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
        if (!applyServerErrors(this.form, error))
          this.errorAccion.set(textoDeError(codigoDe(error)));
      },
    });
  }
}
