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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CuitPipe } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { applyServerErrors } from '@shared/forms/server-errors';
import { validadorCuit } from '@shared/forms/validators/cuit.validator';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  EstadoVacio,
  IndiceSecciones,
  InputCampo,
  Panel,
  SeccionIndice,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { CondicionTributaria } from '../data-access/models/proveedor-fila.dto';
import {
  MetodoPagoProveedor,
  ProveedorDetalleDto,
} from '../data-access/models/proveedor-detalle.dto';
import { ProveedoresApi } from '../data-access/proveedores.api';
import {
  CONDICIONES,
  METODOS_PAGO,
  TEXTOS_CONDICION,
  TEXTOS_METODO_PAGO,
} from '../data-access/textos';

type CampoProveedor =
  | 'razonSocial'
  | 'cuit'
  | 'condicionTributaria'
  | 'email'
  | 'telefono'
  | 'plazoEntregaDias'
  | 'montoMinimoCompra'
  | 'metodosPago';

/** Secciones del formulario, en orden, con los campos de cada una (para el índice y el aviso de la barra). */
const SECCIONES: (SeccionIndice & { campos: CampoProveedor[] })[] = [
  {
    id: 'datos-fiscales',
    etiqueta: 'Datos fiscales',
    campos: ['razonSocial', 'cuit', 'condicionTributaria'],
  },
  { id: 'contacto', etiqueta: 'Contacto', campos: ['email', 'telefono'] },
  {
    id: 'condiciones-comerciales',
    etiqueta: 'Condiciones comerciales',
    campos: ['plazoEntregaDias', 'montoMinimoCompra', 'metodosPago'],
  },
];

/** Hasta dos decimales, igual que acepta el backend. */
const DOS_DECIMALES = /^\d+(\.\d{1,2})?$/;

const formatoCuit = new CuitPipe();

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Formulario único de alta y edición de un proveedor (patrón Formulario, mockup 03, con índice de secciones). Con
 * `:id` en la ruta carga el proveedor y guarda cambios; sin él, crea uno nuevo.
 */
@Component({
  selector: 'app-proveedor-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    IndiceSecciones,
    Panel,
    Campo,
    InputCampo,
    BarraAcciones,
    Boton,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
    FechaPipe,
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

  protected readonly secciones: SeccionIndice[] = SECCIONES;
  protected readonly condiciones = CONDICIONES;
  protected readonly textosCondicion = TEXTOS_CONDICION;
  protected readonly metodos = METODOS_PAGO;
  protected readonly textosMetodo = TEXTOS_METODO_PAGO;

  protected readonly edicion = computed(() => this.id() !== undefined);
  /** Id válido del proveedor a editar; `null` si la ruta trae un id que no es un número. */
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
    cuit: ['', [Validators.required, validadorCuit]],
    condicionTributaria: this.fb.control<CondicionTributaria | null>(null, Validators.required),
    email: ['', [Validators.required, Validators.maxLength(254), Validators.email]],
    telefono: ['', [Validators.required, Validators.maxLength(30)]],
    plazoEntregaDias: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(365),
      Validators.pattern(/^\d+$/),
    ]),
    montoMinimoCompra: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.pattern(DOS_DECIMALES),
    ]),
    metodosPago: this.fb.control<MetodoPagoProveedor[]>([], Validators.required),
  });

  /** Métodos de pago marcados, como signal para la plantilla. */
  private readonly seleccionMetodos = toSignal(this.form.controls.metodosPago.valueChanges, {
    initialValue: this.form.controls.metodosPago.value,
  });
  protected readonly metodosMarcados = computed(() => new Set(this.seleccionMetodos()));

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  constructor() {
    // Al cargar el proveedor a editar, completa el formulario
    effect(() => {
      const proveedor = this.proveedor();
      if (proveedor) {
        untracked(() =>
          this.form.reset({
            razonSocial: proveedor.razonSocial,
            cuit: formatoCuit.transform(proveedor.cuit),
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
      : 'Abastecedor de mercadería que recibe las órdenes de compra. Los campos con * son obligatorios.';
  }

  protected errorDe(campo: CampoProveedor): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (campo === 'metodosPago' && control.errors?.['required'])
      return 'Seleccionar al menos un método de pago.';
    if (campo === 'plazoEntregaDias' && control.errors?.['pattern'])
      return 'Ingresar una cantidad entera de días.';
    if (campo === 'montoMinimoCompra' && control.errors?.['pattern']) return 'Hasta dos decimales.';
    return textoDeValidacion(control.errors);
  }

  /** Aviso de la barra de acciones: cuántos campos requieren corrección y en qué secciones. */
  protected aviso(): string | null {
    if (!this.enviado()) return null;
    const conErrores = SECCIONES.map((s) => ({
      etiqueta: s.etiqueta,
      invalidos: s.campos.filter((c) => this.form.controls[c].invalid).length,
    })).filter((s) => s.invalidos > 0);
    const total = conErrores.reduce((suma, s) => suma + s.invalidos, 0);
    if (total === 0) return null;
    const nombres = conErrores.map((s) => s.etiqueta);
    const donde =
      nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
    return total === 1
      ? `1 campo requiere corrección en ${donde}.`
      : `${total} campos requieren corrección en ${donde}.`;
  }

  protected alternarMetodo(metodo: MetodoPagoProveedor, marcado: boolean): void {
    const actuales = new Set(this.seleccionMetodos());
    if (marcado) actuales.add(metodo);
    else actuales.delete(metodo);
    const control = this.form.controls.metodosPago;
    control.setValue(METODOS_PAGO.filter((m) => actuales.has(m)));
    control.markAsTouched();
    control.markAsDirty();
  }

  protected guardar(): void {
    this.enviado.set(true);
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.errorAccion.set(null);
    const valor = this.form.getRawValue();
    const dto = {
      ...valor,
      condicionTributaria: valor.condicionTributaria as CondicionTributaria,
      plazoEntregaDias: Number(valor.plazoEntregaDias),
      montoMinimoCompra: Number(valor.montoMinimoCompra),
    };
    const id = this.idProveedor();
    const solicitud = id ? this.api.actualizar(id, dto) : this.api.crear(dto);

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
