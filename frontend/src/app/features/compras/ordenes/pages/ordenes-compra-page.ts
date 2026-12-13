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
import { AuthStore } from '@core/auth/auth.store';
import { ESTADO_ORDEN_COMPRA } from '@core/estados/estados';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
import { pageQueryDesdeUrl } from '@shared/data-access/page-query';
import { rangoInvalido } from '@shared/data-access/rango-fechas';
import {
  AccionMenu,
  AccionesFila,
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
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
import { OrdenCompraFilaDto, ProveedorOpcionDto } from '../data-access/models/orden-compra.dto';
import { accionesDe } from '../data-access/orden-compra';
import { OrdenesCompraApi } from '../data-access/ordenes-compra.api';
import { AccionesOrdenCompra } from './acciones-orden';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['estado', 'proveedorId', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Órdenes de compra (patrón Listado, mockup 02), de la más reciente a la más antigua. La búsqueda, los filtros, el orden
 * y la página viven en la URL; las fechas de emisión, como días `AAAA-MM-DD`, que la API incluye en el rango. El menú de
 * cada fila ofrece «Ver», «Descargar PDF» y, según el estado, cancelar la orden o cerrarla con faltante.
 */
@Component({
  selector: 'app-ordenes-compra-page',
  imports: [
    RouterLink,
    Cabecera,
    Tabla,
    CeldaTabla,
    AccionesFila,
    MenuAcciones,
    Paginador,
    EstadoVacio,
    Alerta,
    Boton,
    Icono,
    InputCampo,
    Sello,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ordenes-compra-page.html',
  styleUrl: './ordenes-compra-page.scss',
})
export default class OrdenesCompraPage {
  private readonly api = inject(OrdenesCompraApi);
  private readonly acciones = inject(AccionesOrdenCompra);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly query = pageQueryDesdeUrl({ orden: 'fecha', direccion: 'desc' });
  protected readonly rangoInvalido = computed(() => rangoInvalido(this.query()));

  protected readonly lista = httpResource<Paginado<OrdenCompraFilaDto>>(() =>
    this.rangoInvalido() ? undefined : this.api.listarUrl(this.query()),
  );
  protected readonly filas = computed<OrdenCompraFilaDto[]>(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().total : 0,
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);
  /** Órdenes cuyo PDF se está descargando: su acción queda deshabilitada hasta terminar. */
  protected readonly descargando = signal<ReadonlySet<number>>(new Set());

  /** La emisión consulta el detalle del proveedor, que requiere `proveedores:gestionar`. */
  protected readonly puedeEmitir = computed(() => this.auth.puede('proveedores:gestionar'));
  /** La lista de proveedores del filtro se consulta con `proveedores:gestionar` o `productos:leer`. */
  protected readonly filtraProveedor = computed(
    () => this.auth.puede('proveedores:gestionar') || this.auth.puede('productos:leer'),
  );
  private readonly proveedores = httpResource<Paginado<ProveedorOpcionDto>>(() =>
    this.filtraProveedor() ? this.api.proveedoresUrl() : undefined,
  );
  protected readonly opcionesProveedor = computed(() =>
    this.proveedores.hasValue() ? this.proveedores.value().datos : [],
  );

  protected readonly opcionesEstado = Object.entries(ESTADO_ORDEN_COMPRA).map(
    ([valor, estado]) => [valor, estado.texto] as const,
  );
  protected readonly estadoDe = (o: OrdenCompraFilaDto) => ESTADO_ORDEN_COMPRA[o.estado];

  protected filtro(clave: Filtro): string {
    return this.query().filtros?.[clave] ?? '';
  }
  protected readonly filtrado = computed(
    () => !!this.query().q || FILTROS.some((clave) => !!this.query().filtros?.[clave]),
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<OrdenCompraFilaDto>[] = [
    { clave: 'numero', encabezado: 'Número', principal: true, ordenable: true },
    {
      clave: 'proveedor',
      encabezado: 'Proveedor',
      ordenable: true,
      valor: (o) => o.proveedor,
    },
    { clave: 'fecha', encabezado: 'Emisión', ordenable: true },
    { clave: 'entrega', encabezado: 'Entrega estimada', secundaria: true },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'total', encabezado: 'Total', alinear: 'fin', ordenable: true },
  ];
  protected readonly claveFila = (o: OrdenCompraFilaDto) => o.id;
  protected readonly descripcionFila = (o: OrdenCompraFilaDto) => `la orden ${o.numeroOrden}`;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fecha',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue() || this.rangoInvalido()) return null;
    const total = this.total();
    const cantidad =
      total === 1 ? '1 orden de compra' : `${total.toLocaleString('es-AR')} órdenes de compra`;
    if (this.filtrado()) {
      return total === 1
        ? '1 orden coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    }
    if (total === 0) return 'El sistema todavía no registra órdenes de compra.';
    return total === 1
      ? '1 orden de compra emitida, con su estado de recepción.'
      : `${cantidad} emitidas, de la más reciente a la más antigua.`;
  });

  /** Menú de cada fila: «Ver» primero y las acciones que admite el estado de la orden. */
  protected readonly menu = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((o) => {
          const disponibles = accionesDe(o.estado);
          const items: AccionMenu[] = [
            {
              etiqueta: 'Ver',
              alHacer: () => void this.router.navigate(['/compras/ordenes', o.id, 'ver']),
            },
            {
              etiqueta: 'Descargar PDF',
              deshabilitada: this.descargando().has(o.id),
              alHacer: () => this.descargar(o),
            },
          ];
          if (disponibles.cerrarConFaltante) {
            items.push({ etiqueta: 'Cerrar con faltante', alHacer: () => this.cerrar(o) });
          }
          if (disponibles.cancelar) {
            items.push({ etiqueta: 'Cancelar', peligro: true, alHacer: () => this.cancelar(o) });
          }
          return [o.id, items];
        }),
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

  protected filtrar(clave: Filtro, evento: Event): void {
    const valor = (evento.target as HTMLInputElement | HTMLSelectElement).value;
    this.query.actualizar({ filtros: { ...this.query().filtros, [clave]: valor } });
  }

  protected quitarFiltros(): void {
    clearTimeout(this.temporizador);
    this.texto.set('');
    const filtros = { ...this.query().filtros };
    for (const clave of FILTROS) delete filtros[clave];
    this.query.actualizar({ q: '', filtros });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }

  private descargar(orden: OrdenCompraFilaDto): void {
    if (this.descargando().has(orden.id)) return;
    this.errorAccion.set(null);
    this.marcarDescarga(orden.id, true);
    this.acciones
      .descargarPdf(orden)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.marcarDescarga(orden.id, false),
        error: (error: unknown) => {
          this.marcarDescarga(orden.id, false);
          this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  private marcarDescarga(id: number, enCurso: boolean): void {
    this.descargando.update((ids) => {
      const nuevos = new Set(ids);
      if (enCurso) nuevos.add(id);
      else nuevos.delete(id);
      return nuevos;
    });
  }

  private cancelar(orden: OrdenCompraFilaDto): void {
    this.errorAccion.set(null);
    this.acciones
      .cancelar(orden)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toasts.exito('Orden cancelada.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }

  private cerrar(orden: OrdenCompraFilaDto): void {
    this.errorAccion.set(null);
    this.acciones
      .cerrarConFaltante(orden)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toasts.exito('Orden cerrada con faltante.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
