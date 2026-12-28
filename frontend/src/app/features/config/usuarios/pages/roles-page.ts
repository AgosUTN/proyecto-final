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
import { RolFilaDto } from '../data-access/models/rol-fila.dto';
import { RolesApi } from '../data-access/roles.api';
import { RUTA_SECCION, SECCIONES_USUARIOS, SeccionUsuarios } from '../usuarios.secciones';

const ESPERA_BUSQUEDA_MS = 300;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Pestaña «Roles» de Usuarios y roles (patrón Listado, mockup 02). Los roles no son fijos: el administrador los crea
 * con los permisos que elige.
 */
@Component({
  selector: 'app-roles-page',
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
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './roles-page.html',
  styleUrl: './roles-page.scss',
})
export default class RolesPage {
  private readonly api = inject(RolesApi);
  private readonly router = inject(Router);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_USUARIOS;

  protected readonly query = pageQueryDesdeUrl({ orden: 'nombre' });
  protected readonly lista = httpResource<Paginado<RolFilaDto>>(() =>
    this.api.listarUrl(this.query()),
  );

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);
  protected readonly incluirInactivos = computed(
    () => this.query().filtros?.['incluirInactivos'] === 'true',
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<RolFilaDto>[] = [
    {
      clave: 'nombre',
      encabezado: 'Rol',
      ordenable: true,
      principal: true,
      valor: (r) => r.nombre,
    },
    {
      clave: 'cantidadPermisos',
      encabezado: 'Permisos',
      alinear: 'fin',
      valor: (r) => r.cantidadPermisos,
    },
    { clave: 'usuariosActivos', encabezado: 'Usuarios activos', alinear: 'fin' },
    { clave: 'estado', encabezado: 'Estado' },
  ];
  protected readonly claveFila = (r: RolFilaDto) => r.id;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'nombre',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    const q = this.query().q;
    const cantidad = total === 1 ? '1 rol' : `${total.toLocaleString('es-AR')} roles`;
    if (q) return total === 1 ? `1 rol coincide con «${q}».` : `${cantidad} coinciden con «${q}».`;
    if (this.incluirInactivos()) return `${cantidad} en total, incluidos los inactivos.`;
    if (total === 0) return 'El sistema no tiene roles activos.';
    return total === 1
      ? '1 rol activo. Los permisos de cada usuario son los de su rol.'
      : `${cantidad} activos. Los permisos de cada usuario son los de su rol.`;
  });

  protected readonly acciones = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((r) => [
          r.id,
          [
            {
              etiqueta: 'Ver',
              alHacer: () => void this.router.navigate(['/config/usuarios/roles', r.id, 'ver']),
            },
            {
              etiqueta: 'Editar',
              alHacer: () => void this.router.navigate(['/config/usuarios/roles', r.id]),
            },
            {
              etiqueta: 'Ver usuarios',
              alHacer: () =>
                void this.router.navigate(['/config/usuarios'], {
                  queryParams: { rolId: r.id, ...(r.activo ? {} : { incluirInactivos: true }) },
                }),
            },
            r.activo
              ? { etiqueta: 'Desactivar', peligro: true, alHacer: () => this.desactivar(r) }
              : { etiqueta: 'Reactivar', alHacer: () => this.reactivar(r) },
          ],
        ]),
      ),
  );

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

  protected quitarBusqueda(): void {
    clearTimeout(this.temporizador);
    this.texto.set('');
    this.query.actualizar({ q: '' });
  }

  protected alternarInactivos(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).checked ? 'true' : '';
    this.query.actualizar({ filtros: { ...this.query().filtros, incluirInactivos: valor } });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }

  private desactivar(rol: RolFilaDto): void {
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Desactivar rol',
        mensaje:
          `El rol «${rol.nombre}» dejará de otorgar permisos y podrá reactivarse más adelante. Si no tiene ` +
          'usuarios asignados, se eliminará de forma definitiva. Un rol con usuarios activos no puede desactivarse.',
        accion: 'Desactivar rol',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.eliminar(rol.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ baja }) => {
          this.toasts.exito(baja === 'fisica' ? 'Rol eliminado.' : 'Rol desactivado.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }

  private reactivar(rol: RolFilaDto): void {
    this.errorAccion.set(null);
    this.api
      .reactivar(rol.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toasts.exito('Rol reactivado.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
