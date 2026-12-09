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
  viewChild,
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
import { CondicionIva, NOMBRE_CONDICION_IVA } from '@core/estados/nombres';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Respuesta } from '@shared/data-access/api.types';
import { bloquearEnLectura, esLectura, selloDeActivo, textoDias } from '@shared/forms/lectura';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from '@shared/forms/secciones';
import { applyServerErrors } from '@shared/forms/server-errors';
import { validadorCuit } from '@shared/forms/validators/cuit';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  Autocompletar,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  EstadoVacio,
  FichaIncrustable,
  InputCampo,
  ModoFormulario,
  OpcionAutocompletar,
  SeccionFormularioPanel,
  SeccionesFormulario,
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
  | 'condicionIva'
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

// Mismos límites que los esquemas del backend (decisiones de implementación, CLIENTE_MAYORISTA y Direccion)
/** CUIT con o sin guiones: 2, 8 y 1 dígitos. El duplicado lo informa el backend. */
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

/**
 * Formulario único de un cliente mayorista (patrón Formulario, mockups 18 a 20). Entra completo en escritorio y tablet,
 * así que solo usa pestañas en teléfono. En `:id/ver` lo muestra en solo lectura y, como ficha, dentro del modal de
 * «Ver» (design-system.md, «Ver y solo lectura»).
 */
@Component({
  selector: 'app-cliente-mayorista-form-page',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    SeccionesFormulario,
    SeccionFormularioPanel,
    Campo,
    InputCampo,
    InputImporte,
    Autocompletar,
    BarraAcciones,
    Boton,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
    ArsPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cliente-mayorista-form-page.html',
  styleUrl: './cliente-mayorista-form-page.scss',
})
export default class ClienteMayoristaFormPage implements FichaIncrustable {
  private readonly api = inject(ClientesMayoristasApi);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Parámetro `:id` de la ruta; ausente en el alta. */
  readonly id = input<string>();
  /** `lectura` en `:id/ver` (dato de la ruta); `ficha` dentro del modal de «Ver». */
  readonly modo = input<ModoFormulario>('edicion');

  protected readonly lectura = computed(() => esLectura(this.modo()));
  protected readonly puedeEditar = computed(() => this.auth.puede('mayoristas:administrar'));
  protected readonly textoDias = textoDias;

  protected readonly provincias = OPCIONES_PROVINCIA;
  protected readonly condicionesIva = Object.entries(NOMBRE_CONDICION_IVA) as [
    CondicionIva,
    string,
  ][];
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

  readonly fichaTitulo = computed(() => this.cliente()?.razonSocial ?? null);
  readonly fichaSello = computed(() => {
    const cliente = this.cliente();
    return cliente ? selloDeActivo(cliente.activo) : null;
  });

  protected readonly form = this.fb.group({
    razonSocial: ['', [Validators.required, Validators.maxLength(150)]],
    cuit: ['', [Validators.required, Validators.pattern(FORMATO_CUIT), validadorCuit]],
    condicionIva: this.fb.control<CondicionIva | null>(null, Validators.required),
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

  // Opciones de usuario: los disponibles para un cliente que coinciden con lo escrito, con una espera breve
  private readonly busquedaUsuario = signal('');
  private readonly resultadosUsuario = rxResource({
    // En solo lectura no se busca: el usuario actual ya figura entre las opciones
    params: () => (this.eligeUsuario() && !this.lectura() ? this.busquedaUsuario() : undefined),
    stream: ({ params }) =>
      params === undefined
        ? of([])
        : timer(ESPERA_BUSQUEDA_MS).pipe(switchMap(() => this.api.buscarUsuarios(params))),
  });
  protected readonly opcionesUsuario = computed<OpcionAutocompletar<number>[]>(() => {
    const opciones = (this.resultadosUsuario.hasValue() ? this.resultadosUsuario.value() : []).map(
      (u) => ({ valor: u.id, etiqueta: u.nombreUsuario, detalle: u.email }),
    );
    // El usuario actual no figura entre los disponibles: se agrega para que el campo muestre su nombre
    const actual = this.cliente()?.usuario;
    if (actual && !opciones.some((o) => o.valor === actual.id)) {
      opciones.unshift({ valor: actual.id, etiqueta: actual.nombreUsuario, detalle: '' });
    }
    return opciones;
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);
  protected readonly estado = estadoSecciones(this.form, this.secciones(), this.enviado);
  private readonly ficha = viewChild(SeccionesFormulario);

  constructor() {
    bloquearEnLectura(this.form, this.lectura);
    nombrarMiga(() => (this.modo() === 'lectura' ? this.fichaTitulo() : null));
    effect(() => {
      const cliente = this.cliente();
      if (cliente) {
        untracked(() =>
          this.form.reset({
            razonSocial: cliente.razonSocial,
            cuit: formatearCuit(cliente.cuit),
            condicionIva: cliente.condicionIva,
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
    if (this.lectura()) return this.fichaTitulo() ?? 'Cliente mayorista';
    return this.edicion() ? 'Editar cliente mayorista' : 'Nuevo cliente mayorista';
  }

  protected bajada(): string {
    const cliente = this.cliente();
    if (this.lectura()) {
      const cuit = cliente ? `CUIT ${formatearCuit(cliente.cuit)}. ` : '';
      return this.puedeEditar()
        ? `${cuit}Ficha en solo lectura: para modificarla, «Editar cliente mayorista».`
        : `${cuit}Ficha en solo lectura.`;
    }
    return cliente
      ? `${cliente.razonSocial} · CUIT ${formatearCuit(cliente.cuit)}. Los campos con * son obligatorios.`
      : 'Datos fiscales, condiciones comerciales y direcciones del cliente. Los campos con * son obligatorios.';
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
      condicionIva: valores.condicionIva as CondicionIva,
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
        if (applyServerErrors(this.form, error)) this.ficha()?.enfocarPrimerError();
        else this.errorAccion.set(textoDeError(codigoDe(error)));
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

  /**
   * Pestañas del formulario en teléfono, con los campos de cada una (para sus indicadores y el aviso de la barra). Las
   * direcciones cuentan cada campo inválido, no el grupo.
   */
  private secciones(): SeccionCampos<CampoCliente>[] {
    const invalidosDe = (nombre: NombreDireccion) =>
      Object.values(this.form.controls[nombre].controls).filter((c) => c.invalid).length;
    return [
      {
        id: 'identificacion',
        etiqueta: 'Identificación',
        campos: ['razonSocial', 'cuit', 'condicionIva', 'telefono', 'emailFacturacion'],
      },
      {
        id: 'condiciones',
        etiqueta: 'Condiciones',
        campos: ['limiteCredito', 'plazoPagoDefault', 'usuarioId'],
      },
      {
        id: 'direcciones',
        etiqueta: 'Direcciones',
        campos: [],
        contar: () => invalidosDe('direccionFiscal') + invalidosDe('direccionEntrega'),
      },
    ];
  }
}
