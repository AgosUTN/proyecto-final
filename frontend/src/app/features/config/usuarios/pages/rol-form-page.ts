import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  viewChild,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { nombrarMiga } from '@core/navigation/breadcrumbs';
import { Respuesta } from '@shared/data-access/api.types';
import { bloquearEnLectura, esLectura, selloDeActivo, modoFormulario } from '@shared/forms/lectura';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from '@shared/forms/secciones';
import { applyServerErrors } from '@shared/forms/server-errors';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  EstadoVacio,
  FichaIncrustable,
  InputCampo,
  ModoFormulario,
  SeccionFormularioPanel,
  SeccionesFormulario,
  Sello,
  Skeleton,
  ToastService,
} from '@shared/ui';
import {
  GrupoDePermisos,
  TEXTOS_PERMISO,
  permisosPorGrupo,
} from '../data-access/catalogo-permisos';
import { RolDetalleDto } from '../data-access/models/rol-detalle.dto';
import { RolesApi } from '../data-access/roles.api';

type CampoRol = 'nombre' | 'descripcion' | 'permisos';

/** Orden de los permisos en el catálogo: se envían siempre en ese orden. */
const ORDEN_CATALOGO = Object.keys(TEXTOS_PERMISO) as Permiso[];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Formulario único de un rol (patrón Formulario, mockup 03, con la selección de permisos por módulo). Los roles no son
 * fijos: la autorización verifica permisos, nunca el nombre del rol. En `:id/ver` lo muestra en solo lectura, con solo
 * los permisos otorgados, y, como ficha, dentro del modal de «Ver» (design-system.md, «Ver y solo lectura»).
 */
@Component({
  selector: 'app-rol-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Cabecera,
    SeccionesFormulario,
    SeccionFormularioPanel,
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
  templateUrl: './rol-form-page.html',
  styleUrl: './rol-form-page.scss',
})
export default class RolFormPage implements FichaIncrustable {
  private readonly api = inject(RolesApi);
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
  protected readonly puedeEditar = computed(() => this.auth.puede('usuarios:administrar'));

  protected readonly grupos: GrupoDePermisos[] = permisosPorGrupo();
  protected readonly totalPermisos = ORDEN_CATALOGO.length;

  protected readonly edicion = computed(() => this.id() !== undefined);
  protected readonly idRol = computed(() => {
    const id = Number(this.id());
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  protected readonly detalle = httpResource<Respuesta<RolDetalleDto>>(() => {
    const id = this.idRol();
    return id ? this.api.obtenerUrl(id) : undefined;
  });
  protected readonly rol = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly noEncontrado = computed(
    () =>
      this.edicion() &&
      (this.idRol() === null || codigoDe(this.detalle.error()) === 'NO_ENCONTRADO'),
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() && !this.noEncontrado()
      ? textoDeError(codigoDe(this.detalle.error()))
      : null,
  );

  readonly fichaTitulo = computed(() => this.rol()?.nombre ?? null);
  readonly fichaSello = computed(() => {
    const rol = this.rol();
    return rol ? selloDeActivo(rol.activo) : null;
  });

  protected readonly form = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(80)]],
    descripcion: ['', [Validators.required, Validators.maxLength(255)]],
    permisos: this.fb.control<Permiso[]>([], Validators.required),
  });

  /** Permisos marcados, como signal para la plantilla. */
  protected readonly seleccion = toSignal(this.form.controls.permisos.valueChanges, {
    initialValue: this.form.controls.permisos.value,
  });
  protected readonly seleccionados = computed(() => new Set(this.seleccion()));

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  /** Pestañas del formulario con sus campos; Permisos muestra cuántos están seleccionados. */
  protected readonly estado = estadoSecciones(
    this.form,
    [
      { id: 'datos-generales', etiqueta: 'Datos generales', campos: ['nombre', 'descripcion'] },
      { id: 'permisos', etiqueta: 'Permisos', campos: ['permisos'] },
    ] satisfies SeccionCampos<'nombre' | 'descripcion' | 'permisos'>[],
    this.enviado,
    () => ({ permisos: this.seleccion().length }),
  );
  private readonly ficha = viewChild(SeccionesFormulario);

  constructor() {
    bloquearEnLectura(this.form, this.lectura);
    nombrarMiga(() => (this.modo() === 'lectura' ? this.fichaTitulo() : null));
    effect(() => {
      const rol = this.rol();
      if (rol) {
        untracked(() =>
          this.form.reset({
            nombre: rol.nombre,
            descripcion: rol.descripcion,
            permisos: rol.permisos,
          }),
        );
      }
    });
  }

  protected titulo(): string {
    if (this.lectura()) return this.fichaTitulo() ?? 'Rol';
    return this.edicion() ? 'Editar rol' : 'Nuevo rol';
  }

  protected bajada(): string {
    const rol = this.rol();
    if (this.lectura()) {
      const usuarios = rol ? `${this.textoUsuarios(rol.usuariosActivos)}. ` : '';
      return this.puedeEditar()
        ? `${usuarios}Ficha en solo lectura: para modificarla, «Editar rol».`
        : `${usuarios}Ficha en solo lectura.`;
    }
    if (!rol)
      return 'Nombre del rol y permisos que otorga a sus usuarios. Los campos con * son obligatorios.';
    if (rol.usuariosActivos === 0)
      return `Permisos de «${rol.nombre}», sin usuarios activos asignados.`;
    const usuarios =
      rol.usuariosActivos === 1 ? '1 usuario activo' : `${rol.usuariosActivos} usuarios activos`;
    return `Permisos de «${rol.nombre}», asignado a ${usuarios}. Los cambios rigen de inmediato.`;
  }

  private textoUsuarios(cantidad: number): string {
    if (cantidad === 0) return 'Sin usuarios activos asignados';
    return cantidad === 1 ? '1 usuario activo asignado' : `${cantidad} usuarios activos asignados`;
  }

  protected errorDe(campo: CampoRol): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (campo === 'permisos' && control.errors?.['required'])
      return 'Seleccionar al menos un permiso.';
    return textoDeValidacion(control.errors);
  }

  protected cantidadEnGrupo(grupo: GrupoDePermisos): number {
    const seleccionados = this.seleccionados();
    return grupo.permisos.filter((p) => seleccionados.has(p.permiso)).length;
  }

  protected alternar(permiso: Permiso, marcado: boolean): void {
    const actuales = new Set(this.seleccion());
    if (marcado) actuales.add(permiso);
    else actuales.delete(permiso);
    this.establecer(actuales);
  }

  protected alternarGrupo(grupo: GrupoDePermisos, marcado: boolean): void {
    const actuales = new Set(this.seleccion());
    for (const { permiso } of grupo.permisos) {
      if (marcado) actuales.add(permiso);
      else actuales.delete(permiso);
    }
    this.establecer(actuales);
  }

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
    const dto = this.form.getRawValue();
    const id = this.idRol();
    const solicitud = id ? this.api.actualizar(id, dto) : this.api.crear(dto);

    solicitud.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        // El rol puede ser el de la propia sesión: el menú y las acciones toman los permisos nuevos de inmediato
        if (id) void this.auth.actualizarPermisos();
        this.toasts.exito(id ? 'Cambios guardados.' : 'Rol creado.');
        void this.router.navigate(['/config/usuarios/roles']);
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        if (applyServerErrors(this.form, error)) this.ficha()?.enfocarPrimerError();
        else this.errorAccion.set(textoDeError(codigoDe(error)));
      },
    });
  }

  private establecer(permisos: Set<Permiso>): void {
    const control = this.form.controls.permisos;
    control.setValue(ORDEN_CATALOGO.filter((p) => permisos.has(p)));
    control.markAsTouched();
    control.markAsDirty();
  }
}
