import { NgTemplateOutlet } from '@angular/common';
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
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { of, switchMap, timer } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { applyServerErrors } from '@shared/forms/server-errors';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  Autocompletar,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  EstadoVacio,
  InputCampo,
  OpcionAutocompletar,
  Panel,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { ClientesMayoristasApi } from '../data-access/clientes-mayoristas.api';
import {
  ClienteMayoristaDetalleDto,
  DireccionDto,
} from '../data-access/models/cliente-mayorista-detalle.dto';
import { OPCIONES_PROVINCIA, Provincia } from '../data-access/textos';

type CampoCliente =
  | 'razonSocial'
  | 'cuit'
  | 'emailFacturacion'
  | 'telefono'
  | 'limiteCredito'
  | 'plazoPagoDefault'
  | 'usuarioId';
type CampoDireccion = keyof DireccionForm;
type NombreDireccion = 'direccionFiscal' | 'direccionEntrega';

interface DireccionForm {
  calle: FormControl<string>;
  numero: FormControl<string>;
  piso: FormControl<string>;
  departamento: FormControl<string>;
  codigoPostal: FormControl<string>;
  localidad: FormControl<string>;
  provincia: FormControl<Provincia | null>;
}

/** Secciones del formulario, para indicar dónde están los campos a corregir. */
const SECCIONES: { titulo: string; campos: (CampoCliente | NombreDireccion)[] }[] = [
  { titulo: 'Datos fiscales', campos: ['razonSocial', 'cuit', 'direccionFiscal'] },
  { titulo: 'Contacto y entrega', campos: ['emailFacturacion', 'telefono', 'direccionEntrega'] },
  { titulo: 'Condiciones comerciales', campos: ['limiteCredito', 'plazoPagoDefault'] },
  { titulo: 'Acceso', campos: ['usuarioId'] },
];

// Mismos límites que los esquemas del backend (decisiones de implementación, CLIENTE_MAYORISTA y Direccion)
/** CUIT con o sin guiones: 2, 8 y 1 dígitos. El dígito verificador y el duplicado los informa el backend. */
const FORMATO_CUIT = /^\d{2}-?\d{8}-?\d$/;
/** Código postal de 4 dígitos o CPA (letra, 4 dígitos y 3 letras), sin distinguir mayúsculas. */
const FORMATO_CODIGO_POSTAL = /^(\d{4}|[A-Za-z]\d{4}[A-Za-z]{3})$/;
const DIAS_MAXIMOS = 365;
/** Mayor importe que admite una columna DECIMAL(12,2). */
const MONTO_MAXIMO = 9_999_999_999.99;
const ESPERA_BUSQUEDA_MS = 300;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

function enumerar(elementos: string[]): string {
  return elementos.length > 1
    ? `${elementos.slice(0, -1).join(', ')} y ${elementos[elementos.length - 1]}`
    : elementos.join('');
}

/** Formulario único de alta y edición de un cliente mayorista (patrón Formulario, mockup 03). */
@Component({
  selector: 'app-cliente-mayorista-form-page',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Panel,
    Campo,
    InputCampo,
    Autocompletar,
    BarraAcciones,
    Boton,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cliente-mayorista-form-page.html',
  styleUrl: './cliente-mayorista-form-page.scss',
})
export default class ClienteMayoristaFormPage {
  private readonly api = inject(ClientesMayoristasApi);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Parámetro `:id` de la ruta; ausente en el alta. */
  readonly id = input<string>();

  protected readonly provincias = OPCIONES_PROVINCIA;
  protected readonly diasMaximos = DIAS_MAXIMOS;
  /** La lista de usuarios requiere el permiso para administrarlos; sin él, el usuario se muestra sin cambios. */
  protected readonly eligeUsuario = computed(() => this.auth.puede('usuarios:administrar'));

  protected readonly edicion = computed(() => this.id() !== undefined);
  protected readonly idCliente = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  protected readonly detalle = httpResource<Respuesta<ClienteMayoristaDetalleDto>>(() => {
    const id = this.idCliente();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  protected readonly cliente = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly noEncontrado = computed(
    () =>
      this.edicion() &&
      (this.idCliente() === null || codigoDe(this.detalle.error()) === 'NO_ENCONTRADO'),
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
    direccionFiscal: this.direccion(),
    emailFacturacion: ['', [Validators.required, Validators.maxLength(254), Validators.email]],
    telefono: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(30)]],
    direccionEntrega: this.direccion(),
    limiteCredito: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(MONTO_MAXIMO),
      maxDecimales(2),
    ]),
    plazoPagoDefault: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(DIAS_MAXIMOS),
      Validators.pattern(/^\d+$/),
    ]),
    usuarioId: this.fb.control<number | null>(null),
  });

  // Opciones de usuario: usuarios activos que coinciden con lo escrito, con una espera breve
  private readonly busquedaUsuario = signal('');
  private readonly resultadosUsuario = rxResource({
    params: () => (this.eligeUsuario() ? this.busquedaUsuario() : undefined),
    stream: ({ params }) =>
      params === undefined
        ? of([])
        : timer(ESPERA_BUSQUEDA_MS).pipe(switchMap(() => this.api.buscarUsuarios(params))),
  });
  protected readonly opcionesUsuario = computed<OpcionAutocompletar<number>[]>(() => {
    const opciones = (this.resultadosUsuario.hasValue() ? this.resultadosUsuario.value() : []).map(
      (u) => ({ valor: u.id, etiqueta: u.nombreUsuario, detalle: u.email }),
    );
    // El usuario actual siempre está entre las opciones, para que el campo muestre su nombre
    const actual = this.cliente()?.usuario;
    if (actual && !opciones.some((o) => o.valor === actual.id)) {
      opciones.unshift({ valor: actual.id, etiqueta: actual.nombreUsuario, detalle: '' });
    }
    return opciones;
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  constructor() {
    effect(() => {
      const cliente = this.cliente();
      if (cliente) {
        untracked(() =>
          this.form.reset({
            razonSocial: cliente.razonSocial,
            cuit: formatearCuit(cliente.cuit),
            direccionFiscal: this.valoresDireccion(cliente.direccionFiscal),
            emailFacturacion: cliente.emailFacturacion,
            telefono: cliente.telefono,
            direccionEntrega: this.valoresDireccion(cliente.direccionEntrega),
            limiteCredito: cliente.limiteCredito,
            plazoPagoDefault: cliente.plazoPagoDefault,
            usuarioId: cliente.usuario?.id ?? null,
          }),
        );
      }
    });
  }

  protected titulo(): string {
    return this.edicion() ? 'Editar cliente mayorista' : 'Nuevo cliente mayorista';
  }

  protected bajada(): string {
    const cliente = this.cliente();
    return cliente
      ? `Datos de «${cliente.razonSocial}». Los campos con * son obligatorios.`
      : 'Datos fiscales, direcciones y condiciones de crédito y de pago del cliente. Los campos con * son obligatorios.';
  }

  protected errorDe(campo: CampoCliente): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    const errores = control.errors;
    if (campo === 'cuit' && errores?.['pattern'])
      return 'Ingresar los 11 dígitos del CUIT, con o sin guiones.';
    if (campo === 'plazoPagoDefault' && errores?.['pattern'] && !errores['min'])
      return 'Ingresar una cantidad entera de días.';
    return textoDeValidacion(errores);
  }

  protected errorDireccion(nombre: NombreDireccion, campo: CampoDireccion): string | null {
    const control = this.form.controls[nombre].controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (campo === 'codigoPostal' && control.errors?.['pattern'])
      return 'Ingresar 4 dígitos o el código postal argentino de 8 caracteres.';
    return textoDeValidacion(control.errors);
  }

  protected grupoDireccion(nombre: NombreDireccion): FormGroup<DireccionForm> {
    return this.form.controls[nombre];
  }

  /** Copia la dirección fiscal en la de entrega. */
  protected copiarDireccionFiscal(): void {
    const entrega = this.form.controls.direccionEntrega;
    entrega.setValue(this.form.controls.direccionFiscal.getRawValue());
    entrega.markAllAsTouched();
  }

  protected buscarUsuario(texto: string): void {
    this.busquedaUsuario.set(texto);
  }

  protected quitarUsuario(): void {
    this.form.controls.usuarioId.setValue(null);
    this.form.controls.usuarioId.markAsDirty();
  }

  protected aviso(): string | null {
    if (!this.enviado()) return null;
    const invalidos = SECCIONES.map((s) => ({
      titulo: s.titulo,
      cantidad: s.campos.reduce((suma, c) => suma + this.invalidos(c), 0),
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
      direccionFiscal: this.datosDireccion(valores.direccionFiscal),
      direccionEntrega: this.datosDireccion(valores.direccionEntrega),
      limiteCredito: valores.limiteCredito as number,
      plazoPagoDefault: valores.plazoPagoDefault as number,
    };
    const id = this.idCliente();
    const solicitud = id ? this.api.actualizar(id, datos) : this.api.crear(datos);

    solicitud.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.toasts.exito(id ? 'Cambios guardados.' : 'Cliente mayorista creado.');
        void this.router.navigate(['/ventas/mayoristas']);
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        if (!applyServerErrors(this.form, error))
          this.errorAccion.set(textoDeError(codigoDe(error)));
      },
    });
  }

  private direccion(): FormGroup<DireccionForm> {
    return this.fb.group({
      calle: ['', [Validators.required, Validators.maxLength(100)]],
      numero: ['', [Validators.required, Validators.maxLength(10)]],
      piso: ['', Validators.maxLength(10)],
      departamento: ['', Validators.maxLength(10)],
      codigoPostal: ['', [Validators.required, Validators.pattern(FORMATO_CODIGO_POSTAL)]],
      localidad: ['', [Validators.required, Validators.maxLength(100)]],
      provincia: this.fb.control<Provincia | null>(null, Validators.required),
    });
  }

  private valoresDireccion(d: DireccionDto) {
    return { ...d, piso: d.piso ?? '', departamento: d.departamento ?? '' };
  }

  private datosDireccion(d: ReturnType<FormGroup<DireccionForm>['getRawValue']>) {
    return {
      ...d,
      piso: d.piso || null,
      departamento: d.departamento || null,
      provincia: d.provincia as Provincia,
    };
  }

  private invalidos(campo: CampoCliente | NombreDireccion): number {
    const control = this.form.controls[campo];
    if (!(control instanceof FormGroup)) return control.invalid ? 1 : 0;
    return Object.values(control.controls).filter((c) => c.invalid).length;
  }
}
