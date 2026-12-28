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
import { ArsPipe } from '@core/formatters/ars.pipe';
import { CuitPipe } from '@core/formatters/cuit.pipe';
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
import { AuthStore } from '@core/auth/auth.store';
import {
  RUTA_SECCION_PROVEEDORES,
  SECCIONES_PROVEEDORES,
  SeccionProveedores,
} from '../proveedores.secciones';
import { ProveedorFilaDto } from '../data-access/models/proveedor-fila.dto';
import { ProveedoresApi } from '../data-access/proveedores.api';
import {
  OPCIONES_CONDICION_TRIBUTARIA,
  TEXTOS_CONDICION_TRIBUTARIA,
  textoDePlazo,
} from '../data-access/textos';

const ESPERA_BUSQUEDA_MS = 300;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Listado de proveedores (patrón Listado, mockup 02). La búsqueda, la condición tributaria, la inclusión de
 * inactivos, el orden y la página viven en la URL.
 */
@Component({
  selector: 'app-proveedores-page',
  imports: [
    RouterLink,
    Cabecera,
    Tabla,
    CeldaTabla,
    AccionesFila,
    Paginador,
    MenuAcciones,
    Pestanas,
    EstadoVacio,
    Alerta,
    Boton,
    Icono,
    InputCampo,
    Sello,
    ArsPipe,
    CuitPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proveedores-page.html',
  styleUrl: './proveedores-page.scss',
})
export default class ProveedoresPage {
  private readonly api = inject(ProveedoresApi);
  private readonly router = inject(Router);
  /** Las pestañas se muestran a quien también administra las condiciones de pago. */
  protected readonly conPestanas = inject(AuthStore).puede('compras:gestionar');
  protected readonly secciones = SECCIONES_PROVEEDORES;

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION_PROVEEDORES[seccion as SeccionProveedores]]);
  }
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly condiciones = OPCIONES_CONDICION_TRIBUTARIA;

  protected readonly query = pageQueryDesdeUrl({ orden: 'razonSocial' });
  protected readonly lista = httpResource<Paginado<ProveedorFilaDto>>(() =>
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

  protected readonly condicion = computed(
    () => this.query().filtros?.['condicionTributaria'] ?? '',
  );
  protected readonly incluirInactivos = computed(
    () => this.query().filtros?.['incluirInactivos'] === 'true',
  );
  protected readonly filtrado = computed(() => !!this.query().q || !!this.condicion());

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<ProveedorFilaDto>[] = [
    {
      clave: 'razonSocial',
      encabezado: 'Razón social',
      ordenable: true,
      principal: true,
      valor: (p) => p.razonSocial,
    },
    { clave: 'cuit', encabezado: 'CUIT', ordenable: true },
    {
      clave: 'condicionTributaria',
      encabezado: 'Condición tributaria',
      valor: (p) => TEXTOS_CONDICION_TRIBUTARIA[p.condicionTributaria],
    },
    {
      clave: 'plazoEntregaDias',
      encabezado: 'Plazo de entrega',
      alinear: 'fin',
      ordenable: true,
      valor: (p) => textoDePlazo(p.plazoEntregaDias),
    },
    { clave: 'montoMinimoCompra', encabezado: 'Monto mínimo', alinear: 'fin', ordenable: true },
    { clave: 'estado', encabezado: 'Estado' },
  ];
  protected readonly claveFila = (p: ProveedorFilaDto) => p.id;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'razonSocial',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 proveedor' : `${total.toLocaleString('es-AR')} proveedores`;
    if (this.filtrado())
      return total === 1
        ? '1 proveedor coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    if (this.incluirInactivos()) return `${cantidad} en total, incluidos los inactivos.`;
    if (total === 0) return 'El sistema no tiene proveedores activos.';
    return total === 1
      ? '1 proveedor activo disponible para las órdenes de compra.'
      : `${cantidad} activos disponibles para las órdenes de compra.`;
  });

  protected readonly acciones = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((p) => [
          p.id,
          [
            {
              etiqueta: 'Ver',
              alHacer: () => void this.router.navigate(['/compras/proveedores', p.id, 'ver']),
            },
            {
              etiqueta: 'Editar',
              alHacer: () => void this.router.navigate(['/compras/proveedores', p.id]),
            },
            p.activo
              ? { etiqueta: 'Eliminar', peligro: true, alHacer: () => this.eliminar(p) }
              : { etiqueta: 'Reactivar', alHacer: () => this.reactivar(p) },
          ],
        ]),
      ),
  );

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
  }

  protected buscar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.texto.set(valor);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.query.actualizar({ q: valor }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrarCondicion(evento: Event): void {
    this.actualizarFiltro('condicionTributaria', (evento.target as HTMLSelectElement).value);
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
    const { condicionTributaria: _condicion, ...resto } = this.query().filtros ?? {};
    this.query.actualizar({ q: '', filtros: resto });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }

  private actualizarFiltro(clave: string, valor: string): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, [clave]: valor } });
  }

  private eliminar(proveedor: ProveedorFilaDto): void {
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Eliminar proveedor',
        mensaje:
          `Se eliminará el proveedor «${proveedor.razonSocial}». Si tiene órdenes de compra o suministra ` +
          'productos, quedará desactivado: no recibirá nuevas órdenes de compra y podrá reactivarse.',
        accion: 'Eliminar proveedor',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.eliminar(proveedor.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ baja }) => {
          this.toasts.exito(baja === 'fisica' ? 'Proveedor eliminado.' : 'Proveedor desactivado.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }

  private reactivar(proveedor: ProveedorFilaDto): void {
    this.errorAccion.set(null);
    this.api
      .reactivar(proveedor.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toasts.exito('Proveedor reactivado.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
