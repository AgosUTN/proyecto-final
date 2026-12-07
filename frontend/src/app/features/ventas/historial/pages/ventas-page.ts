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
import { ESTADO_FACTURACION, ESTADO_VENTA } from '@core/estados/estados';
import { NOMBRE_CANAL, NOMBRE_MEDIO } from '@core/estados/nombres';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
import { PageQuery, pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  Alerta,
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
import { VentaFilaDto } from '../data-access/models/ventas.dto';
import { VentasApi } from '../data-access/ventas.api';

const ESPERA_BUSQUEDA_MS = 300;

/** Diferencia horaria de Argentina, sin horario de verano: el día del filtro se interpreta en esa zona. */
const ZONA_ARGENTINA = '-03:00';

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['estado', 'estadoFacturacion', 'canal', 'medioPago', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/** Día siguiente a una fecha `AAAA-MM-DD`, en el mismo formato. */
function diaSiguiente(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + 1)).toISOString().slice(0, 10);
}

/**
 * Historial de ventas (patrón Listado, mockup 02): las ventas de todos los canales, de la más reciente a la más
 * antigua. Los filtros, la búsqueda, el orden y la página viven en la URL; las fechas, como días `AAAA-MM-DD`.
 */
@Component({
  selector: 'app-ventas-page',
  imports: [
    RouterLink,
    Cabecera,
    Tabla,
    CeldaTabla,
    Paginador,
    EstadoVacio,
    Alerta,
    Boton,
    InputCampo,
    Sello,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ventas-page.html',
  styleUrl: './ventas-page.scss',
})
export default class VentasPage {
  private readonly api = inject(VentasApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly query = pageQueryDesdeUrl({ orden: 'fecha', direccion: 'desc' });

  protected readonly desde = computed(() => this.query().filtros?.['desde'] ?? '');
  protected readonly hasta = computed(() => this.query().filtros?.['hasta'] ?? '');
  protected readonly rangoInvalido = computed(
    () => !!this.desde() && !!this.hasta() && this.desde() > this.hasta(),
  );

  /** Consulta para la API: los días de la URL pasan a instantes con la zona de Argentina; `hasta` es exclusivo. */
  private readonly consultaApi = computed<PageQuery | undefined>(() => {
    if (this.rangoInvalido()) return undefined;
    const consulta = this.query();
    const filtros = { ...consulta.filtros };
    if (filtros['desde']) filtros['desde'] = `${filtros['desde']}T00:00:00${ZONA_ARGENTINA}`;
    if (filtros['hasta'])
      filtros['hasta'] = `${diaSiguiente(filtros['hasta'])}T00:00:00${ZONA_ARGENTINA}`;
    return { ...consulta, filtros };
  });

  protected readonly lista = httpResource<Paginado<VentaFilaDto>>(() => {
    const consulta = this.consultaApi();
    return consulta ? this.api.listarUrl(consulta) : undefined;
  });

  protected readonly filas = computed<VentaFilaDto[]>(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().total : 0,
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  protected readonly estadoDe = (v: VentaFilaDto) => ESTADO_VENTA[v.estado];
  protected readonly facturacionDe = (v: VentaFilaDto) => ESTADO_FACTURACION[v.estadoFacturacion];
  protected readonly canalDe = (v: VentaFilaDto) => NOMBRE_CANAL[v.canal];
  protected readonly medioDe = (v: VentaFilaDto) => NOMBRE_MEDIO[v.medioPago];

  protected readonly opcionesEstado = Object.entries(ESTADO_VENTA).map(
    ([valor, estado]) => [valor, estado.texto] as const,
  );
  protected readonly opcionesFacturacion = Object.entries(ESTADO_FACTURACION).map(
    ([valor, estado]) => [valor, estado.texto] as const,
  );
  protected readonly opcionesCanal = Object.entries(NOMBRE_CANAL);
  protected readonly opcionesMedio = Object.entries(NOMBRE_MEDIO);

  protected filtro(clave: Filtro): string {
    return this.query().filtros?.[clave] ?? '';
  }
  protected readonly filtrado = computed(
    () => !!this.query().q || FILTROS.some((clave) => !!this.query().filtros?.[clave]),
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<VentaFilaDto>[] = [
    { clave: 'numero', encabezado: 'Venta', principal: true },
    { clave: 'fecha', encabezado: 'Fecha', ordenable: true },
    { clave: 'cliente', encabezado: 'Comprador' },
    { clave: 'canal', encabezado: 'Canal y medio de pago', secundaria: true },
    {
      clave: 'unidades',
      encabezado: 'Unidades',
      alinear: 'fin',
      secundaria: true,
      valor: (v) => v.unidades,
    },
    { clave: 'total', encabezado: 'Total', alinear: 'fin', ordenable: true },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'estadoFacturacion', encabezado: 'Facturación', secundaria: true },
  ];
  protected readonly claveFila = (v: VentaFilaDto) => v.id;
  protected readonly descripcionFila = (v: VentaFilaDto) => `la venta ${v.numero}`;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fecha',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue() || this.rangoInvalido()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 venta' : `${total.toLocaleString('es-AR')} ventas`;
    if (this.filtrado()) {
      return total === 1
        ? '1 venta coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    }
    if (total === 0) return 'El sistema todavía no registra ventas.';
    return total === 1
      ? '1 venta registrada, con su comprobante y su estado de cobro.'
      : `${cantidad} registradas en todos los canales, de la más reciente a la más antigua.`;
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
}
