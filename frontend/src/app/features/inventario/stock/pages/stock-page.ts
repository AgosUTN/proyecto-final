import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { PageQuery, pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  AccionMenu,
  AccionesFila,
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ClaveFila,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  InputCampo,
  MenuAcciones,
  OrdenTabla,
  Paginador,
  PanelDetalle,
  Pestanas,
  Sello,
  Skeleton,
  Tabla,
  ToastService,
} from '@shared/ui';
import { abrirAjustarStock } from '../components/ajustar-stock';
import {
  TEXTOS_TIPO_MOVIMIENTO,
  atributosDe,
  cantidadConSigno,
  selloDeNivel,
} from '../data-access/movimientos';
import {
  CategoriaOpcionDto,
  StockDetalleDto,
  StockFilaDto,
  StockResumenDto,
} from '../data-access/models/stock.dto';
import { StockApi } from '../data-access/stock.api';
import { RUTA_SECCION, SECCIONES_STOCK, SeccionStock } from '../stock.secciones';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['categoriaId', 'nivel', 'activo'] as const;

/** Parámetro de la URL con la variante cuyo detalle se muestra; no es un filtro de la API. */
const PARAM_VARIANTE = 'variante';

export const NIVELES: { valor: string; etiqueta: string }[] = [
  { valor: 'BAJO', etiqueta: 'Stock bajo' },
  { valor: 'SIN_STOCK', etiqueta: 'Sin stock' },
];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

function cantidad(n: number, singular: string, plural: string): string {
  return n === 1 ? `1 ${singular}` : `${n.toLocaleString('es-AR')} ${plural}`;
}

/**
 * Stock por variante (patrón Listado con detalle, mockups 12 a 15): tabla con filtros y, al elegir una variante, su
 * detalle al lado con los últimos movimientos y el ajuste manual (CUU9.5). La búsqueda, los filtros, el orden, la
 * página y la variante elegida viven en la URL.
 */
@Component({
  selector: 'app-stock-page',
  imports: [
    RouterLink,
    Cabecera,
    Pestanas,
    Tabla,
    CeldaTabla,
    AccionesFila,
    Paginador,
    PanelDetalle,
    MenuAcciones,
    EstadoVacio,
    Alerta,
    Boton,
    InputCampo,
    Sello,
    Skeleton,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stock-page.html',
  styleUrl: './stock-page.scss',
})
export default class StockPage {
  private readonly api = inject(StockApi);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_STOCK;
  protected readonly niveles = NIVELES;
  protected readonly textosTipo = TEXTOS_TIPO_MOVIMIENTO;
  protected readonly cantidadConSigno = cantidadConSigno;
  protected readonly atributosDe = atributosDe;
  protected readonly selloDeNivel = selloDeNivel;
  protected readonly puedeAjustar = computed(() => this.auth.puede('stock:ajustar'));

  protected readonly query = pageQueryDesdeUrl({ orden: 'producto' });

  /**
   * Consulta para la API, sin la variante elegida (no filtra el listado). Solo cambia si cambian sus valores: elegir o
   * cerrar una variante no vuelve a pedir el listado.
   */
  private readonly consultaApi = computed<PageQuery>(
    () => {
      const consulta = this.query();
      const { [PARAM_VARIANTE]: _variante, ...filtros } = consulta.filtros ?? {};
      return { ...consulta, filtros };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  protected readonly lista = httpResource<Paginado<StockFilaDto>>(() =>
    this.api.listarUrl(this.consultaApi()),
  );
  protected readonly resumen = httpResource<Respuesta<StockResumenDto>>(() =>
    this.api.resumenUrl(),
  );
  protected readonly categorias = httpResource<Paginado<CategoriaOpcionDto>>(() =>
    this.api.categoriasUrl(),
  );
  protected readonly opcionesCategoria = computed(() =>
    this.categorias.hasValue() ? this.categorias.value().datos : [],
  );

  /** Variante elegida, leída de la URL. */
  protected readonly activa = toSignal(
    this.ruta.queryParamMap.pipe(
      map((params) => {
        const id = Number(params.get(PARAM_VARIANTE));
        return Number.isInteger(id) && id > 0 ? id : null;
      }),
    ),
    { initialValue: null },
  );
  protected readonly detalle = httpResource<Respuesta<StockDetalleDto>>(() => {
    const id = this.activa();
    return id === null ? undefined : this.api.obtenerUrl(id);
  });
  protected readonly variante = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly errorDetalle = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly categoria = computed(() => this.query().filtros?.['categoriaId'] ?? '');
  protected readonly nivel = computed(() => this.query().filtros?.['nivel'] ?? '');
  protected readonly estado = computed(() => this.query().filtros?.['activo'] ?? '');
  protected readonly filtrado = computed(
    () => !!this.query().q || !!this.categoria() || !!this.nivel() || !!this.estado(),
  );

  /** Texto del buscador. Solo lo cambia quien escribe, para no pisar lo que se está tecleando. */
  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<StockFilaDto>[] = [
    { clave: 'producto', encabezado: 'Variante', ordenable: true, principal: true },
    { clave: 'categoria', encabezado: 'Categoría', valor: (f) => f.categoria },
    { clave: 'disponible', encabezado: 'Disponible', alinear: 'fin', ordenable: true },
    { clave: 'estado', encabezado: 'Estado' },
  ];
  protected readonly claveFila = (f: StockFilaDto) => f.varianteId;
  protected readonly descripcionFila = (f: StockFilaDto) => `${f.producto}, SKU ${f.codigoSku}`;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'producto',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (this.filtrado()) {
      if (!this.lista.hasValue()) return null;
      const total = this.total();
      return total === 1
        ? '1 variante coincide con los filtros.'
        : `${total.toLocaleString('es-AR')} variantes coinciden con los filtros.`;
    }
    if (!this.resumen.hasValue()) return null;
    const r = this.resumen.value().datos;
    if (r.variantes === 0) return 'El catálogo todavía no tiene variantes con stock registrado.';
    const base = `${cantidad(r.variantes, 'variante', 'variantes')} en ${cantidad(r.productos, 'producto', 'productos')}.`;
    if (r.sinStock === 0 && r.bajoMinimo === 0) {
      return `${base} Todas tienen unidades disponibles y ningún producto está por debajo de su stock mínimo.`;
    }
    const partes: string[] = [];
    if (r.sinStock > 0) {
      partes.push(
        r.sinStock === 1
          ? '1 variante no tiene unidades disponibles'
          : `${r.sinStock.toLocaleString('es-AR')} variantes no tienen unidades disponibles`,
      );
    }
    if (r.bajoMinimo > 0) {
      partes.push(
        r.bajoMinimo === 1
          ? '1 pertenece a un producto por debajo de su stock mínimo'
          : `${r.bajoMinimo.toLocaleString('es-AR')} pertenecen a productos por debajo de su stock mínimo`,
      );
    }
    return `${base} ${partes.join(' y ')}.`;
  });

  /** Acciones de cada fila, calculadas una vez por página. */
  protected readonly acciones = computed(() => {
    const puedeAjustar = this.puedeAjustar();
    return new Map<number, AccionMenu[]>(
      this.filas().map((f) => [
        f.varianteId,
        [
          { etiqueta: 'Ver detalle', alHacer: () => this.elegir(f.varianteId) },
          { etiqueta: 'Ver movimientos', alHacer: () => this.verMovimientos(f.varianteId) },
          ...(puedeAjustar ? [{ etiqueta: 'Ajustar stock', alHacer: () => this.ajustar(f) }] : []),
        ],
      ]),
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionStock]]);
  }

  /** Muestra el detalle de la variante sin cambiar la página ni los filtros del listado. */
  protected elegir(clave: ClaveFila | null): void {
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { [PARAM_VARIANTE]: clave ?? null },
      queryParamsHandling: 'merge',
    });
  }

  protected verMovimientos(varianteId: number): void {
    void this.router.navigate([RUTA_SECCION.movimientos], { queryParams: { varianteId } });
  }

  protected buscar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.texto.set(valor);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.query.actualizar({ q: valor }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrar(clave: (typeof FILTROS)[number], evento: Event): void {
    this.query.actualizar({
      filtros: { ...this.query().filtros, [clave]: (evento.target as HTMLSelectElement).value },
    });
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

  /** Ajuste manual de la variante: abre el drawer, registra el ajuste y actualiza el detalle y el listado. */
  protected ajustar(
    fila: Pick<StockFilaDto, 'varianteId' | 'producto' | 'codigoSku' | 'disponible'>,
  ): void {
    this.errorAccion.set(null);
    abrirAjustarStock(this.dialogo, {
      producto: fila.producto,
      codigoSku: fila.codigoSku,
      disponible: fila.disponible,
    })
      .pipe(
        switchMap((dto) => this.api.ajustar(fila.varianteId, dto)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Ajuste registrado.');
          if (this.activa() !== fila.varianteId) this.elegir(fila.varianteId);
          else this.detalle.reload();
          this.lista.reload();
          this.resumen.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
