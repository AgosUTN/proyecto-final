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
  Sello,
  Tabla,
  ToastService,
} from '@shared/ui';
import { ClientesMayoristasApi } from '../data-access/clientes-mayoristas.api';
import { ClienteMayoristaFilaDto } from '../data-access/models/cliente-mayorista-fila.dto';
import { OPCIONES_PROVINCIA, textoDeLocalidad, textoDePlazoPago } from '../data-access/textos';

const ESPERA_BUSQUEDA_MS = 300;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Listado de clientes mayoristas (patrón Listado, mockup 02). La búsqueda, la provincia de entrega, la inclusión de
 * inactivos, el orden y la página viven en la URL.
 */
@Component({
  selector: 'app-clientes-mayoristas-page',
  imports: [
    RouterLink,
    Cabecera,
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
    ArsPipe,
    CuitPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clientes-mayoristas-page.html',
  styleUrl: './clientes-mayoristas-page.scss',
})
export default class ClientesMayoristasPage {
  private readonly api = inject(ClientesMayoristasApi);
  private readonly router = inject(Router);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly provincias = OPCIONES_PROVINCIA;

  protected readonly query = pageQueryDesdeUrl({ tamanio: 10, orden: 'razonSocial' });
  protected readonly lista = httpResource<Paginado<ClienteMayoristaFilaDto>>(() =>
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

  protected readonly provincia = computed(() => this.query().filtros?.['provincia'] ?? '');
  protected readonly incluirInactivos = computed(
    () => this.query().filtros?.['incluirInactivos'] === 'true',
  );
  protected readonly filtrado = computed(() => !!this.query().q || !!this.provincia());

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<ClienteMayoristaFilaDto>[] = [
    {
      clave: 'razonSocial',
      encabezado: 'Razón social',
      ordenable: true,
      principal: true,
      valor: (c) => c.razonSocial,
    },
    { clave: 'cuit', encabezado: 'CUIT', ordenable: true },
    {
      clave: 'localidadEntrega',
      encabezado: 'Entrega',
      secundaria: true,
      valor: (c) => textoDeLocalidad(c.localidadEntrega, c.provinciaEntrega),
    },
    {
      clave: 'plazoPagoDefault',
      encabezado: 'Plazo de pago',
      alinear: 'fin',
      ordenable: true,
      valor: (c) => textoDePlazoPago(c.plazoPagoDefault),
    },
    { clave: 'limiteCredito', encabezado: 'Límite de crédito', alinear: 'fin', ordenable: true },
    { clave: 'estado', encabezado: 'Estado' },
  ];
  protected readonly claveFila = (c: ClienteMayoristaFilaDto) => c.id;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'razonSocial',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    const cantidad =
      total === 1 ? '1 cliente mayorista' : `${total.toLocaleString('es-AR')} clientes mayoristas`;
    if (this.filtrado())
      return total === 1
        ? '1 cliente mayorista coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    if (this.incluirInactivos()) return `${cantidad} en total, incluidos los inactivos.`;
    if (total === 0) return 'El sistema no tiene clientes mayoristas activos.';
    return total === 1
      ? '1 cliente mayorista activo, con sus condiciones de crédito y de pago.'
      : `${cantidad} activos, con sus condiciones de crédito y de pago.`;
  });

  protected readonly acciones = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((c) => [
          c.id,
          [
            {
              etiqueta: 'Ver',
              alHacer: () => void this.router.navigate(['/ventas/mayoristas', c.id, 'ver']),
            },
            {
              etiqueta: 'Ver cuenta corriente',
              alHacer: () => void this.router.navigate(['/ventas/mayoristas', c.id]),
            },
            {
              etiqueta: 'Editar',
              alHacer: () => void this.router.navigate(['/ventas/mayoristas', c.id, 'editar']),
            },
            c.activo
              ? { etiqueta: 'Eliminar', peligro: true, alHacer: () => this.eliminar(c) }
              : { etiqueta: 'Reactivar', alHacer: () => this.reactivar(c) },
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

  protected filtrarProvincia(evento: Event): void {
    this.actualizarFiltro('provincia', (evento.target as HTMLSelectElement).value);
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
    const { provincia: _provincia, ...resto } = this.query().filtros ?? {};
    this.query.actualizar({ q: '', filtros: resto });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }

  private actualizarFiltro(clave: string, valor: string): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, [clave]: valor } });
  }

  private eliminar(cliente: ClienteMayoristaFilaDto): void {
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Eliminar cliente mayorista',
        mensaje:
          `Se eliminará el cliente «${cliente.razonSocial}». Si tiene ventas registradas, quedará ` +
          'desactivado y podrá reactivarse desde este listado.',
        accion: 'Eliminar cliente',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.eliminar(cliente.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ baja }) => {
          this.toasts.exito(
            baja === 'fisica' ? 'Cliente mayorista eliminado.' : 'Cliente mayorista desactivado.',
          );
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }

  private reactivar(cliente: ClienteMayoristaFilaDto): void {
    this.errorAccion.set(null);
    this.api
      .reactivar(cliente.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toasts.exito('Cliente mayorista reactivado.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
