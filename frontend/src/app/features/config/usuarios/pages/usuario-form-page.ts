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
import { switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Respuesta } from '@shared/data-access/api.types';
import { bloquearEnLectura, esLectura, selloDeActivo, modoFormulario } from '@shared/forms/lectura';
import { applyServerErrors } from '@shared/forms/server-errors';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  DialogoService,
  EstadoVacio,
  FichaIncrustable,
  InputCampo,
  FuenteReferencia,
  ModoFormulario,
  SelectorReferencia,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import {
  VALIDADORES_CONTRASENA,
  abrirRestablecerContrasena,
} from '../components/restablecer-contrasena';
import { RolFilaDto } from '../data-access/models/rol-fila.dto';
import { UsuarioDetalleDto } from '../data-access/models/usuario-detalle.dto';
import { RolesApi } from '../data-access/roles.api';
import { UsuariosApi } from '../data-access/usuarios.api';

type CampoUsuario = 'nombreUsuario' | 'email' | 'rolId' | 'contrasena';

/** Mismo formato que valida el backend: el nombre se escribe al iniciar sesión. */
const FORMATO_NOMBRE_USUARIO = /^[A-Za-z0-9._-]+$/;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Formulario único de un usuario (patrón Formulario, mockup 03). En el alta pide la contraseña inicial (RNS-USU-03);
 * en la edición, la contraseña se cambia con «Restablecer contraseña». En `:id/ver` lo muestra en solo lectura y, como
 * ficha, dentro del modal de «Ver» (design-system.md, «Ver y solo lectura»).
 */
@Component({
  selector: 'app-usuario-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    Campo,
    InputCampo,
    SelectorReferencia,
    BarraAcciones,
    Boton,
    Alerta,
    EstadoVacio,
    Skeleton,
    Sello,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './usuario-form-page.html',
})
export default class UsuarioFormPage implements FichaIncrustable {
  private readonly api = inject(UsuariosApi);
  private readonly auth = inject(AuthStore);
  private readonly rolesApi = inject(RolesApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly dialogo = inject(DialogoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Parámetro `:id` de la ruta; ausente en el alta. */
  readonly id = input<string>();
  /** `lectura` en `:id/ver` (dato de la ruta); `ficha` dentro del modal de «Ver». */
  readonly modo = input<ModoFormulario, ModoFormulario | undefined>('edicion', {
    transform: modoFormulario,
  });

  protected readonly lectura = computed(() => esLectura(this.modo()));
  protected readonly puedeEditar = computed(() => this.auth.puede('usuarios:administrar'));

  protected readonly edicion = computed(() => this.id() !== undefined);
  protected readonly idUsuario = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  protected readonly detalle = httpResource<Respuesta<UsuarioDetalleDto>>(() => {
    const id = this.idUsuario();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  protected readonly usuario = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly noEncontrado = computed(
    () =>
      this.edicion() &&
      (this.idUsuario() === null || codigoDe(this.detalle.error()) === 'NO_ENCONTRADO'),
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() && !this.noEncontrado()
      ? textoDeError(codigoDe(this.detalle.error()))
      : null,
  );

  readonly fichaTitulo = computed(() => this.usuario()?.nombreUsuario ?? null);
  readonly fichaSello = computed(() => {
    const usuario = this.usuario();
    return usuario ? selloDeActivo(usuario.activo) : null;
  });

  protected readonly form = this.fb.group({
    nombreUsuario: [
      '',
      [Validators.required, Validators.maxLength(50), Validators.pattern(FORMATO_NOMBRE_USUARIO)],
    ],
    email: ['', [Validators.required, Validators.maxLength(254), Validators.email]],
    rolId: this.fb.control<number | null>(null, Validators.required),
    contrasena: ['', VALIDADORES_CONTRASENA],
  });

  /** Rol del usuario: solo se asignan roles activos. */
  protected readonly fuenteRol: FuenteReferencia<RolFilaDto> = {
    nombre: { singular: 'rol', plural: 'roles' },
    clave: (r) => r.id,
    etiqueta: (r) => r.nombre,
    columnas: [
      { clave: 'nombre', encabezado: 'Nombre', principal: true, valor: (r) => r.nombre },
      {
        clave: 'cantidadPermisos',
        encabezado: 'Permisos',
        alinear: 'fin',
        valor: (r) => r.cantidadPermisos,
      },
      {
        clave: 'usuariosActivos',
        encabezado: 'Usuarios activos',
        alinear: 'fin',
        valor: (r) => r.usuariosActivos,
      },
    ],
    buscar: (consulta) => this.rolesApi.buscarActivos(consulta),
    ficha: 'rol',
  };
  /** Rol actual, para que el campo muestre su nombre aunque esté inactivo. */
  protected readonly rolActual = computed<RolFilaDto | null>(() => {
    const usuario = this.usuario();
    return usuario
      ? {
          id: usuario.rolId,
          nombre: usuario.rol,
          cantidadPermisos: 0,
          usuariosActivos: 0,
          activo: usuario.rolActivo,
        }
      : null;
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  constructor() {
    bloquearEnLectura(this.form, this.lectura);
    nombrarMiga(() => (this.modo() === 'lectura' ? this.fichaTitulo() : null));
    effect(() => {
      // En la edición la contraseña no forma parte del formulario
      const edicion = this.edicion();
      untracked(() => {
        const control = this.form.controls.contrasena;
        if (edicion) control.disable();
        else control.enable();
      });
    });
    effect(() => {
      const usuario = this.usuario();
      if (usuario) {
        untracked(() =>
          this.form.reset({
            nombreUsuario: usuario.nombreUsuario,
            email: usuario.email,
            rolId: usuario.rolId,
            contrasena: '',
          }),
        );
      }
    });
  }

  protected titulo(): string {
    if (this.lectura()) return this.fichaTitulo() ?? 'Usuario';
    return this.edicion() ? 'Editar usuario' : 'Nuevo usuario';
  }

  protected bajada(): string {
    const usuario = this.usuario();
    if (this.lectura()) {
      const rol = usuario ? `Rol ${usuario.rol}. ` : '';
      return this.puedeEditar()
        ? `${rol}Ficha en solo lectura: para modificarla, «Editar usuario».`
        : `${rol}Ficha en solo lectura.`;
    }
    return usuario
      ? `Datos de acceso de «${usuario.nombreUsuario}». Los campos con * son obligatorios.`
      : 'Empleado con acceso al sistema según los permisos de su rol. Los campos con * son obligatorios.';
  }

  protected errorDe(campo: CampoUsuario): string | null {
    const control = this.form.controls[campo];
    return control.touched || this.enviado() ? textoDeValidacion(control.errors) : null;
  }

  protected aviso(): string | null {
    if (!this.enviado()) return null;
    const invalidos = Object.values(this.form.controls).filter((c) => c.invalid).length;
    if (invalidos === 0) return null;
    return invalidos === 1
      ? '1 campo requiere corrección en Datos de acceso.'
      : `${invalidos} campos requieren corrección en Datos de acceso.`;
  }

  protected restablecer(): void {
    const usuario = this.usuario();
    if (!usuario) return;
    this.errorAccion.set(null);
    abrirRestablecerContrasena(this.dialogo, usuario.nombreUsuario)
      .pipe(
        switchMap((contrasena) => this.api.restablecerContrasena(usuario.id, { contrasena })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.toasts.exito('Contraseña restablecida.'),
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }

  protected guardar(): void {
    this.enviado.set(true);
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.errorAccion.set(null);
    const { nombreUsuario, email, rolId, contrasena } = this.form.getRawValue();
    const id = this.idUsuario();
    const datos = { nombreUsuario, email, rolId: rolId as number };
    const solicitud = id
      ? this.api.actualizar(id, datos)
      : this.api.crear({ ...datos, contrasena });

    solicitud.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.toasts.exito(id ? 'Cambios guardados.' : 'Usuario creado.');
        void this.router.navigate(['/config/usuarios']);
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        if (!applyServerErrors(this.form, error))
          this.errorAccion.set(textoDeError(codigoDe(error)));
      },
    });
  }
}
