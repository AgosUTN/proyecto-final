import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
import { pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  AccionMenu,
  AccionesFila,
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  Icono,
  InputCampo,
  MenuAcciones,
  OrdenTabla,
  Paginador,
  Pestanas,
  Sello,
  Tabla,
  ToastService,
} from '@shared/ui';
import { abrirRestablecerContrasena } from '../components/restablecer-contrasena';
import { RolFilaDto } from '../data-access/models/rol-fila.dto';
import { RolesApi } from '../data-access/roles.api';
import { UsuarioFilaDto } from '../data-access/models/usuario-fila.dto';
import { UsuariosApi } from '../data-access/usuarios.api';
import { RUTA_SECCION, SECCIONES_USUARIOS, SeccionUsuarios } from '../usuarios.secciones';

const ESPERA_BUSQUEDA_MS = 300;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Pestaña «Usuarios» de Usuarios y roles (patrón Listado, mockup 02). La búsqueda, el rol, la inclusión de inactivos,
 * el orden y la página viven en la URL.
 */
@Component({
  selector: 'app-usuarios-page',
  imports: [
    RouterLink,
    Cabecera,
    Pestanas,
    Tabla,
    CeldaTabla,
    AccionesFila,
    Paginador,
    MenuAcciones,
    EstadoVacio,
    Alerta,
    Boton,
    Icono,
    InputCampo,
    Sello,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './usuarios-page.html',
  styleUrl: './usuarios-page.scss',
})
export default class UsuariosPage {
  private readonly api = inject(UsuariosApi);
  private readonly rolesApi = inject(RolesApi);
  private readonly router = inject(Router);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_USUARIOS;

  protected readonly query = pageQueryDesdeUrl({ orden: 'nombreUsuario' });
  protected readonly lista = httpResource<Paginado<UsuarioFilaDto>>(() =>
    this.api.listarUrl(this.query()),
  );
  /** Roles para el filtro, incluidos los inactivos (sus usuarios también pueden consultarse). */
  protected readonly roles = httpResource<Paginado<RolFilaDto>>(() =>
    this.rolesApi.listarUrl({
      pagina: 1,
      tamanio: 100,
      orden: 'nombre',
      filtros: { incluirInactivos: 'true' },
    }),
  );

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly opcionesRol = computed(() =>
    this.roles.hasValue() ? this.roles.value().datos : [],
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly rolId = computed(() => this.query().filtros?.['rolId'] ?? '');
  protected readonly incluirInactivos = computed(
    () => this.query().filtros?.['incluirInactivos'] === 'true',
  );
  protected readonly filtrado = computed(() => !!this.query().q || !!this.rolId());

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<UsuarioFilaDto>[] = [
    { clave: 'nombreUsuario', encabezado: 'Usuario', ordenable: true, principal: true },
    { clave: 'rol', encabezado: 'Rol', valor: (u) => u.rol },
    { clave: 'ultimoAcceso', encabezado: 'Último acceso', ordenable: true },
    { clave: 'verificacion', encabezado: 'Verificación en dos pasos', secundaria: true },
    { clave: 'estado', encabezado: 'Estado' },
  ];
  protected readonly claveFila = (u: UsuarioFilaDto) => u.id;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'nombreUsuario',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 usuario' : `${total.toLocaleString('es-AR')} usuarios`;
    if (this.filtrado())
      return total === 1
        ? '1 usuario coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    if (this.incluirInactivos()) return `${cantidad} en total, incluidos los inactivos.`;
    if (total === 0) return 'El sistema no tiene usuarios activos.';
    return total === 1
      ? '1 usuario activo con acceso al sistema.'
      : `${cantidad} activos con acceso al sistema.`;
  });

  protected readonly acciones = computed(() => {
    const propio = this.auth.usuario()?.id;
    return new Map<number, AccionMenu[]>(
      this.filas().map((u) => [
        u.id,
        [
          {
            etiqueta: 'Ver',
            alHacer: () => void this.router.navigate(['/config/usuarios', u.id, 'ver']),
          },
          {
            etiqueta: 'Editar',
            alHacer: () => void this.router.navigate(['/config/usuarios', u.id]),
          },
          { etiqueta: 'Restablecer contraseña', alHacer: () => this.restablecer(u) },
          ...(u.autenticadorActivo
            ? [
                {
                  etiqueta: 'Desactivar verificación en dos pasos',
                  alHacer: () => this.desactivarAutenticador(u),
                },
              ]
            : []),
          u.activo
            ? {
                etiqueta: 'Desactivar',
                peligro: true,
                deshabilitada: u.id === propio,
                alHacer: () => this.desactivar(u),
              }
            : { etiqueta: 'Reactivar', alHacer: () => this.reactivar(u) },
        ],
      ]),
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionUsuarios]]);
  }

  protected buscar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.texto.set(valor);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.query.actualizar({ q: valor }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrarRol(evento: Event): void {
    this.actualizarFiltro('rolId', (evento.target as HTMLSelectElement).value);
  }

  protected alternarInactivos(evento: Event): void {
    this.actualizarFiltro(
      'incluirInactivos',
      (evento.target as HTMLInputElement).checked ? 'true' : '',
    );
  }

  protected quitarFiltros(): void {
    clearTimeout(this.temporizador);
    this.texto.set('');
    const { rolId: _rol, ...resto } = this.query().filtros ?? {};
    this.query.actualizar({ q: '', filtros: resto });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }

  private actualizarFiltro(clave: string, valor: string): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, [clave]: valor } });
  }

  private restablecer(usuario: UsuarioFilaDto): void {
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

  private desactivarAutenticador(usuario: UsuarioFilaDto): void {
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Desactivar verificación en dos pasos',
        mensaje:
          `El usuario «${usuario.nombreUsuario}» iniciará sesión solo con su contraseña y la clave registrada en su ` +
          'aplicación de autenticador dejará de servir. La verificación puede activarse nuevamente desde el perfil ' +
          'del usuario.',
        accion: 'Desactivar verificación',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.desactivarAutenticador(usuario.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Verificación en dos pasos desactivada.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }

  private desactivar(usuario: UsuarioFilaDto): void {
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Desactivar usuario',
        mensaje:
          `El usuario «${usuario.nombreUsuario}» perderá el acceso al sistema de inmediato y podrá reactivarse más ` +
          'adelante. Si nunca inició sesión, se eliminará de forma definitiva.',
        accion: 'Desactivar usuario',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.eliminar(usuario.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ baja }) => {
          this.toasts.exito(baja === 'fisica' ? 'Usuario eliminado.' : 'Usuario desactivado.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }

  private reactivar(usuario: UsuarioFilaDto): void {
    this.errorAccion.set(null);
    this.api
      .reactivar(usuario.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toasts.exito('Usuario reactivado.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
