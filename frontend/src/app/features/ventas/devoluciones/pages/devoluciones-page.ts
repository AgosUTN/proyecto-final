import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { ESTADO_DEVOLUCION } from '@core/estados/estados';
import { NOMBRE_MOTIVO_DEVOLUCION } from '@core/estados/nombres';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { nombreVariante } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
import { pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  EstadoVacio,
  InputCampo,
  OrdenTabla,
  Paginador,
  Sello,
  Tabla,
} from '@shared/ui';
import { DevolucionesApi } from '../data-access/devoluciones.api';
import { DevolucionFilaDto } from '../data-access/models/devoluciones.dto';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». La venta llega desde su detalle. */
const FILTROS = ['estado', 'motivo', 'ventaId'] as const;
type Filtro = (typeof FILTROS)[number];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Devoluciones (patrón Listado, mockup 02; CUU10.1 a 10.4), de la más reciente a la más antigua. Los filtros, la
 * búsqueda, el orden y la página viven en la URL. Cada devolución abre su detalle, donde se evalúa, se registra la
 * recepción de la mercadería y se procesa el reintegro.
 */
@Component({
  selector: 'app-devoluciones-page',
  imports: [
    RouterLink,
    Cabecera,
    Tabla,
    CeldaTabla,
    Paginador,
    EstadoVacio,
    Boton,
    InputCampo,
    Sello,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './devoluciones-page.html',
  styleUrl: './devoluciones-page.scss',
})
export default class DevolucionesPage {
  private readonly api = inject(DevolucionesApi);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly query = pageQueryDesdeUrl({ orden: 'fechaDevolucion', direccion: 'desc' });
  protected readonly lista = httpResource<Paginado<DevolucionFilaDto>>(() =>
    this.api.listarUrl(this.query()),
  );

  protected readonly filas = computed<DevolucionFilaDto[]>(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  protected readonly registra = computed(() => this.auth.puede('devoluciones:registrar'));

  protected readonly estadoDe = (d: DevolucionFilaDto) => ESTADO_DEVOLUCION[d.estado];
  protected readonly motivoDe = (d: DevolucionFilaDto) => NOMBRE_MOTIVO_DEVOLUCION[d.motivo];
  protected readonly varianteDe = nombreVariante;
  protected readonly importeDe = (d: DevolucionFilaDto) =>
    d.importeReembolso + d.importeEnvioReembolsado;

  protected readonly opcionesEstado = Object.entries(ESTADO_DEVOLUCION)
    .filter(([valor]) => valor !== 'SOLICITADA')
    .map(([valor, estado]) => [valor, estado.texto] as const);
  protected readonly opcionesMotivo = Object.entries(NOMBRE_MOTIVO_DEVOLUCION);

  protected filtro(clave: Filtro): string {
    return this.query().filtros?.[clave] ?? '';
  }
  protected readonly filtrado = computed(
    () => !!this.query().q || FILTROS.some((clave) => !!this.query().filtros?.[clave]),
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<DevolucionFilaDto>[] = [
    { clave: 'fechaDevolucion', encabezado: 'Devolución', principal: true, ordenable: true },
    { clave: 'producto', encabezado: 'Producto', secundaria: true },
    {
      clave: 'cantidad',
      encabezado: 'Cantidad',
      alinear: 'fin',
      secundaria: true,
      valor: (d) => d.cantidadDevuelta,
    },
    { clave: 'motivo', encabezado: 'Motivo', secundaria: true },
    { clave: 'importe', encabezado: 'Importe', alinear: 'fin' },
    { clave: 'estado', encabezado: 'Estado', ordenable: true },
  ];
  protected readonly claveFila = (d: DevolucionFilaDto) => d.id;
  protected readonly descripcionFila = (d: DevolucionFilaDto) => `la devolución ${d.numero}`;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fechaDevolucion',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 devolución' : `${total.toLocaleString('es-AR')} devoluciones`;
    if (this.filtrado()) {
      return total === 1
        ? '1 devolución coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    }
    if (total === 0) return 'El sistema todavía no registra devoluciones.';
    return `${cantidad} solicitadas, de la más reciente a la más antigua.`;
  });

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
    const valor = (evento.target as HTMLSelectElement).value;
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
