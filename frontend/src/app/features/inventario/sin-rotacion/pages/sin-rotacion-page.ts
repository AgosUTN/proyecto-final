import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthStore } from '@core/auth/auth.store';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { atributosDe } from '@core/ventas/ticket';
import { Paginado } from '@shared/data-access/api.types';
import { pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  Boton,
  Cabecera,
  CeldaTabla,
  ClaveFila,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  InputCampo,
  OpcionSegmentado,
  OrdenTabla,
  Paginador,
  Segmentado,
  Tabla,
  ToastService,
} from '@shared/ui';
import { abrirCrearLiquidacion } from '../components/crear-liquidacion';
import {
  CategoriaOpcionDto,
  SinRotacionFilaDto,
  SinRotacionPaginaDto,
} from '../data-access/models/sin-rotacion.dto';
import { SinRotacionApi } from '../data-access/sin-rotacion.api';

const ESPERA_BUSQUEDA_MS = 300;

/** Período por defecto del análisis, en días (decisiones de implementación, STOCK_DISPONIBLE). */
const PERIODO_POR_DEFECTO = '30';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

function variantes(cantidad: number): string {
  return cantidad === 1 ? '1 variante' : `${cantidad.toLocaleString('es-AR')} variantes`;
}

function productos(cantidad: number): string {
  return cantidad === 1 ? '1 producto' : `${cantidad.toLocaleString('es-AR')} productos`;
}

/**
 * Productos sin rotación (CUU8.1, patrón Listado): variantes con stock y sin ventas en los últimos 30, 60 o 90 días, con el
 * valor que inmovilizan al costo vigente. La bajada informa el total de todas las variantes detectadas. El período, la
 * búsqueda, la categoría, el orden y la página viven en la URL. Con `descuentos:editar`, las variantes se seleccionan
 * para crear una promoción de liquidación (CUU8.2).
 */
@Component({
  selector: 'app-sin-rotacion-page',
  imports: [
    Cabecera,
    Segmentado,
    Tabla,
    CeldaTabla,
    Paginador,
    EstadoVacio,
    Boton,
    InputCampo,
    ArsPipe,
    FechaPipe,
    PorcentajePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sin-rotacion-page.html',
  styleUrl: './sin-rotacion-page.scss',
})
export default class SinRotacionPage {
  private readonly api = inject(SinRotacionApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);

  protected readonly puedeLiquidar = computed(() => this.auth.puede('descuentos:editar'));
  /** Variantes elegidas para la liquidación. Se vacía al cambiar la página o los filtros. */
  protected readonly seleccion = signal<ClaveFila[]>([]);

  protected readonly atributosDe = atributosDe;
  protected readonly query = pageQueryDesdeUrl({ orden: 'diasSinVenta', direccion: 'desc' });

  protected readonly periodo = computed(
    () => this.query().filtros?.['periodo'] || PERIODO_POR_DEFECTO,
  );
  protected readonly categoria = computed(() => this.query().filtros?.['categoriaId'] ?? '');
  protected readonly filtrado = computed(() => !!this.query().q || !!this.categoria());

  protected readonly opcionesPeriodo: OpcionSegmentado[] = [
    { valor: '30', etiqueta: '30 días' },
    { valor: '60', etiqueta: '60 días' },
    { valor: '90', etiqueta: '90 días' },
  ];

  protected readonly lista = httpResource<SinRotacionPaginaDto>(() =>
    this.api.listarUrl(this.query()),
  );
  private readonly categorias = httpResource<Paginado<CategoriaOpcionDto>>(() =>
    this.api.categoriasUrl(),
  );
  protected readonly opcionesCategoria = computed(() =>
    this.categorias.hasValue() ? this.categorias.value().datos : [],
  );

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  /** Texto del buscador. Solo lo cambia quien escribe, para no pisar lo que se está tecleando. */
  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<SinRotacionFilaDto>[] = [
    { clave: 'producto', encabezado: 'Variante', principal: true, ordenable: true },
    { clave: 'categoria', encabezado: 'Categoría', secundaria: true, valor: (f) => f.categoria },
    { clave: 'disponible', encabezado: 'Disponible', alinear: 'fin', valor: (f) => f.disponible },
    { clave: 'ultimaVenta', encabezado: 'Última venta' },
    { clave: 'diasSinVenta', encabezado: 'Días sin venta', alinear: 'fin', ordenable: true },
    { clave: 'costoVigente', encabezado: 'Costo vigente', alinear: 'fin', secundaria: true },
    { clave: 'descuentoVigente', encabezado: 'Promoción', alinear: 'fin', secundaria: true },
    {
      clave: 'valorInmovilizado',
      encabezado: 'Valor inmovilizado',
      alinear: 'fin',
      ordenable: true,
    },
  ];
  protected readonly claveFila = (f: SinRotacionFilaDto) => f.varianteId;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'diasSinVenta',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const pagina = this.lista.value();
    const dias = `${this.periodo()} días`;
    if (pagina.total === 0) {
      return this.filtrado()
        ? `Ninguna variante sin ventas en los últimos ${dias} coincide con los filtros.`
        : `Todas las variantes con stock registraron ventas en los últimos ${dias}.`;
    }
    const valor = formatearArs(pagina.valorInmovilizado);
    const sujeto = this.filtrado()
      ? `${variantes(pagina.total)} que ${pagina.total === 1 ? 'coincide' : 'coinciden'} con los filtros`
      : `${variantes(pagina.total)} de ${productos(pagina.productos)}`;
    return pagina.total === 1
      ? `${sujeto} no registra ventas en los últimos ${dias} e inmoviliza ${valor} al costo vigente.`
      : `${sujeto} no registran ventas en los últimos ${dias} e inmovilizan ${valor} al costo vigente.`;
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
    effect(() => {
      this.query();
      untracked(() => this.seleccion.set([]));
    });
  }

  protected readonly descripcionFila = (f: SinRotacionFilaDto) =>
    `${f.producto}, SKU ${f.codigoSku}`;

  /** Abre el drawer con las variantes elegidas; al crear la promoción, informa y recarga el listado. */
  protected liquidar(): void {
    const elegidas = new Set(this.seleccion());
    const variantes = this.filas().filter((f) => elegidas.has(f.varianteId));
    if (variantes.length === 0) return;
    abrirCrearLiquidacion(this.dialogo, { variantes, crear: (dto) => this.api.liquidar(dto) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((descuentos) => {
        this.toasts.exito(
          descuentos.length === 1
            ? 'Promoción creada para 1 variante.'
            : `Promoción creada para ${descuentos.length} variantes.`,
        );
        this.seleccion.set([]);
        this.lista.reload();
      });
  }

  protected elegirPeriodo(periodo: string): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, periodo } });
  }

  protected buscar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.texto.set(valor);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.query.actualizar({ q: valor }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrarCategoria(evento: Event): void {
    const categoriaId = (evento.target as HTMLSelectElement).value;
    this.query.actualizar({ filtros: { ...this.query().filtros, categoriaId } });
  }

  protected quitarFiltros(): void {
    clearTimeout(this.temporizador);
    this.texto.set('');
    const filtros = { ...this.query().filtros };
    delete filtros['categoriaId'];
    this.query.actualizar({ q: '', filtros });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }
}
