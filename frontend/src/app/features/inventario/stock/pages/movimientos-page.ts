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
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { PageQuery, pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ChipFiltro,
  ColumnaTabla,
  EstadoVacio,
  InputCampo,
  OrdenTabla,
  Paginador,
  Pestanas,
  Tabla,
} from '@shared/ui';
import { TEXTOS_TIPO_MOVIMIENTO, cantidadConSigno, inicioDelDia } from '../data-access/movimientos';
import {
  MovimientoStockFilaDto,
  StockDetalleDto,
  TipoMovimientoStock,
} from '../data-access/models/stock.dto';
import { StockApi } from '../data-access/stock.api';
import { RUTA_SECCION, SECCIONES_STOCK, SeccionStock } from '../stock.secciones';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['tipo', 'desde', 'hasta', 'varianteId', 'ventaId'] as const;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Historial de movimientos de stock (patrón Listado, mockup 02): inmutable (RNS-MOV-04), del más reciente al más
 * antiguo, con filtros por tipo, rango de fechas, variante y venta. La búsqueda, los filtros y la página viven en la URL.
 * Los movimientos de una venta la nombran (RNS-MOV-08) y enlazan a su detalle para quien consulta las ventas.
 */
@Component({
  selector: 'app-movimientos-page',
  imports: [
    RouterLink,
    Cabecera,
    Pestanas,
    Tabla,
    CeldaTabla,
    Paginador,
    EstadoVacio,
    Alerta,
    Boton,
    ChipFiltro,
    InputCampo,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './movimientos-page.html',
  styleUrl: './movimientos-page.scss',
})
export default class MovimientosPage {
  private readonly api = inject(StockApi);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_STOCK;
  protected readonly textosTipo = TEXTOS_TIPO_MOVIMIENTO;
  protected readonly opcionesTipo = Object.entries(TEXTOS_TIPO_MOVIMIENTO) as [
    TipoMovimientoStock,
    string,
  ][];
  protected readonly cantidadConSigno = cantidadConSigno;

  protected readonly query = pageQueryDesdeUrl({ orden: 'fecha', direccion: 'desc' });

  protected readonly tipo = computed(() => this.query().filtros?.['tipo'] ?? '');
  protected readonly desde = computed(() => this.query().filtros?.['desde'] ?? '');
  protected readonly hasta = computed(() => this.query().filtros?.['hasta'] ?? '');
  protected readonly varianteId = computed(() => {
    const id = Number(this.query().filtros?.['varianteId']);
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  protected readonly ventaId = computed(() => {
    const id = Number(this.query().filtros?.['ventaId']);
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  protected readonly rangoInvalido = computed(
    () => !!this.desde() && !!this.hasta() && this.desde() > this.hasta(),
  );
  protected readonly filtrado = computed(
    () =>
      !!this.query().q ||
      !!this.tipo() ||
      !!this.desde() ||
      !!this.hasta() ||
      this.varianteId() !== null ||
      this.ventaId() !== null,
  );

  /** Consulta para la API: los días de la URL pasan a instantes de Argentina; `hasta` es exclusivo. */
  private readonly consultaApi = computed<PageQuery | undefined>(() => {
    if (this.rangoInvalido()) return undefined;
    const consulta = this.query();
    const filtros = { ...consulta.filtros };
    if (filtros['desde']) filtros['desde'] = inicioDelDia(filtros['desde']);
    if (filtros['hasta']) filtros['hasta'] = inicioDelDia(filtros['hasta'], true);
    return { ...consulta, filtros };
  });

  protected readonly lista = httpResource<Paginado<MovimientoStockFilaDto>>(() => {
    const consulta = this.consultaApi();
    return consulta ? this.api.movimientosUrl(consulta) : undefined;
  });

  /** Variante del filtro, para nombrarla en su chip. */
  private readonly variante = httpResource<Respuesta<StockDetalleDto>>(() => {
    const id = this.varianteId();
    return id === null ? undefined : this.api.obtenerUrl(id);
  });
  protected readonly nombreVariante = computed(() => {
    if (!this.variante.hasValue()) return 'Variante seleccionada';
    const v = this.variante.value().datos;
    return `${v.producto}, SKU ${v.codigoSku}`;
  });

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );

  /** Venta del filtro, para nombrarla en su chip: su número llega en cada uno de sus movimientos. */
  protected readonly nombreVenta = computed(() => {
    const numero = this.filas().find((m) => m.ventaId === this.ventaId())?.venta;
    return numero ? `Venta ${numero}` : 'Venta seleccionada';
  });
  /** El detalle de una venta lo consulta quien lee las ventas o las registra. */
  protected readonly veVentas = computed(
    () =>
      this.auth.puede('ventas:leer') ||
      this.auth.puede('ventas:registrar') ||
      this.auth.puede('ventas:editar'),
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  /** Texto del buscador. Solo lo cambia quien escribe, para no pisar lo que se está tecleando. */
  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<MovimientoStockFilaDto>[] = [
    { clave: 'fecha', encabezado: 'Fecha', ordenable: true },
    { clave: 'variante', encabezado: 'Variante', principal: true },
    { clave: 'tipo', encabezado: 'Tipo', valor: (m) => TEXTOS_TIPO_MOVIMIENTO[m.tipo] },
    { clave: 'cantidad', encabezado: 'Cantidad', alinear: 'fin' },
    { clave: 'motivo', encabezado: 'Motivo', valor: (m) => m.motivo ?? '' },
    { clave: 'usuario', encabezado: 'Usuario', valor: (m) => m.usuario ?? 'Automático' },
  ];
  protected readonly claveFila = (m: MovimientoStockFilaDto) => m.id;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fecha',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    if (this.filtrado()) {
      return total === 1
        ? '1 movimiento coincide con los filtros.'
        : `${total.toLocaleString('es-AR')} movimientos coinciden con los filtros.`;
    }
    if (total === 0) return 'Todavía no se registraron movimientos de stock.';
    return total === 1
      ? '1 movimiento registrado. El historial es inmutable.'
      : `${total.toLocaleString('es-AR')} movimientos registrados. El historial es inmutable.`;
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionStock]]);
  }

  protected buscar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.texto.set(valor);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.query.actualizar({ q: valor }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrar(clave: (typeof FILTROS)[number], evento: Event): void {
    this.query.actualizar({
      filtros: { ...this.query().filtros, [clave]: (evento.target as HTMLInputElement).value },
    });
  }

  protected quitarVariante(): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, varianteId: '' } });
  }

  protected quitarVenta(): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, ventaId: '' } });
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
