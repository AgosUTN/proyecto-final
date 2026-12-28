import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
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
  Pestanas,
  Sello,
  Tabla,
} from '@shared/ui';
import { ProveedorOpcionDto, RecepcionFilaDto } from '../data-access/models/recepcion.dto';
import { RecepcionesApi } from '../data-access/recepciones.api';
import { RUTA_SECCION, SECCIONES_RECEPCIONES, SeccionRecepciones } from '../recepciones.secciones';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['proveedorId', 'desde', 'hasta', 'conIncidencias'] as const;
type Filtro = (typeof FILTROS)[number];

/**
 * Recepciones de mercadería (patrón Listado, mockup 02), de la más reciente a la más antigua. La búsqueda, los filtros,
 * el orden y la página viven en la URL. El sello «Con incidencias» marca las que tienen líneas para resolver; la pestaña
 * «Incidencias» se ofrece a quien las resuelve.
 */
@Component({
  selector: 'app-recepciones-page',
  imports: [
    RouterLink,
    Cabecera,
    Pestanas,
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
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recepciones-page.html',
  styleUrl: './listado-recepciones.scss',
})
export default class RecepcionesPage {
  private readonly api = inject(RecepcionesApi);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  protected readonly secciones = SECCIONES_RECEPCIONES;
  protected readonly query = pageQueryDesdeUrl({ orden: 'fecha', direccion: 'desc' });
  protected readonly rangoInvalido = computed(() => rangoInvalido(this.query()));

  protected readonly lista = httpResource<Paginado<RecepcionFilaDto>>(() =>
    this.rangoInvalido() ? undefined : this.api.listarUrl(this.query()),
  );
  protected readonly filas = computed<RecepcionFilaDto[]>(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().total : 0,
  );
  protected readonly errorCarga = computed(() => {
    const error = this.lista.error();
    return error ? textoDeError(error instanceof ApiError ? error.code : '') : null;
  });

  protected readonly puedeRegistrar = computed(() => this.auth.puede('recepciones:registrar'));
  protected readonly puedeResolver = computed(() => this.auth.puede('recepciones:resolver'));
  /** Permisos con los que la API entrega la lista de proveedores del filtro. */
  protected readonly filtraProveedor = computed(
    () =>
      this.puedeRegistrar() ||
      this.auth.puede('proveedores:gestionar') ||
      this.auth.puede('productos:leer'),
  );
  private readonly proveedores = httpResource<Paginado<ProveedorOpcionDto>>(() =>
    this.filtraProveedor() ? this.api.proveedoresUrl() : undefined,
  );
  protected readonly opcionesProveedor = computed(() =>
    this.proveedores.hasValue() ? this.proveedores.value().datos : [],
  );

  protected filtro(clave: Filtro): string {
    return this.query().filtros?.[clave] ?? '';
  }
  protected readonly filtrado = computed(
    () => !!this.query().q || FILTROS.some((clave) => !!this.query().filtros?.[clave]),
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<RecepcionFilaDto>[] = [
    { clave: 'remito', encabezado: 'Remito', principal: true, ordenable: true },
    {
      clave: 'proveedor',
      encabezado: 'Proveedor',
      ordenable: true,
      valor: (r) => r.proveedor,
    },
    { clave: 'fecha', encabezado: 'Recepción', ordenable: true },
    {
      clave: 'ordenes',
      encabezado: 'Órdenes',
      valor: (r) => (r.ordenes.length ? r.ordenes.join(', ') : 'Sin orden'),
    },
    {
      clave: 'unidades',
      encabezado: 'Unidades',
      alinear: 'fin',
      valor: (r) => r.unidadesRecibidas.toLocaleString('es-AR'),
    },
    { clave: 'incidencias', encabezado: 'Incidencias' },
    {
      clave: 'receptor',
      encabezado: 'Recibida por',
      secundaria: true,
      valor: (r) => r.receptor,
    },
  ];
  protected readonly claveFila = (r: RecepcionFilaDto) => r.id;
  protected readonly descripcionFila = (r: RecepcionFilaDto) =>
    `la recepción del remito ${r.numeroRemito}`;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fecha',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue() || this.rangoInvalido()) return null;
    const total = this.total();
    const texto = total === 1 ? '1 recepción' : `${total.toLocaleString('es-AR')} recepciones`;
    if (this.filtrado()) {
      return `${texto} ${total === 1 ? 'coincide' : 'coinciden'} con los filtros.`;
    }
    if (total === 0) return 'El sistema todavía no registra recepciones de mercadería.';
    return total === 1
      ? '1 recepción registrada.'
      : `${texto} registradas, de la más reciente a la más antigua.`;
  });

  protected readonly menu = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((r) => {
          const items: AccionMenu[] = [
            {
              etiqueta: 'Ver',
              alHacer: () => void this.router.navigate(['/inventario/recepciones', r.id, 'ver']),
            },
          ];
          if (r.incidenciasPendientes > 0 && this.puedeResolver()) {
            items.push({
              etiqueta: 'Resolver incidencias',
              alHacer: () =>
                void this.router.navigate([RUTA_SECCION.incidencias], {
                  queryParams: { recepcionId: r.id },
                }),
            });
          }
          return [r.id, items];
        }),
      ),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.temporizador));
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionRecepciones]]);
  }

  protected buscar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.texto.set(valor);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.query.actualizar({ q: valor }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrar(clave: Filtro, valor: string): void {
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
}
