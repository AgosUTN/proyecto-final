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
import { Router, RouterLink } from '@angular/router';
import { concatMap, filter, from, toArray } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { ESTADO_VENTA } from '@core/estados/estados';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
import { PageQuery, pageQueryDesdeUrl } from '@shared/data-access/page-query';
import { conInstantes, rangoInvalido } from '@shared/data-access/rango-fechas';
import {
  Alerta,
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
  Pestanas,
  Segmentado,
  Sello,
  Tabla,
} from '@shared/ui';
import { FacturacionApi, VENTAS_POR_LOTE } from '../data-access/facturacion.api';
import { VentaFilaDto } from '../data-access/models/facturacion.dto';
import { fueraDePlazo, limiteDeFacturacion, ultimoDiaFueraDePlazo } from '../data-access/plazo';
import { RUTA_SECCION, SECCIONES_FACTURACION, SeccionFacturacion } from '../facturacion.secciones';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['desde', 'hasta', 'plazo'] as const;
type Filtro = (typeof FILTROS)[number];

const PLAZOS: OpcionSegmentado[] = [
  { valor: 'todas', etiqueta: 'Todas' },
  { valor: 'fuera', etiqueta: 'Fuera de plazo' },
];

/** Venta que el lote no facturó, con el texto de su motivo. */
interface Rechazo {
  venta: string;
  motivo: string;
}

/** Resultado de la última facturación en lote, que se informa sobre el listado. */
interface Resultado {
  emitidas: number;
  /** Facturas emitidas que ARCA no llegó a autorizar. */
  sinAutorizar: number;
  rechazos: Rechazo[];
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/** Parte una lista en tramos de hasta `tamanio` elementos. */
function enTramos<T>(lista: T[], tamanio: number): T[][] {
  const tramos: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanio) tramos.push(lista.slice(i, i + tamanio));
  return tramos;
}

/**
 * Ventas pendientes de facturación (patrón Listado, mockup 02). Quien registra ventas selecciona las que corresponde
 * facturar y emite sus facturas en una operación: cada una con el comprador que ya tiene registrado. Las ventas que no
 * pueden facturarse se informan con su motivo y no impiden facturar las demás.
 */
@Component({
  selector: 'app-pendientes-page',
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
    InputCampo,
    Segmentado,
    Sello,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pendientes-page.html',
  styleUrl: './facturacion-page.scss',
})
export default class PendientesPage {
  private readonly api = inject(FacturacionApi);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_FACTURACION;
  protected readonly query = pageQueryDesdeUrl({ tamanio: 10, orden: 'fecha', direccion: 'asc' });

  protected readonly desde = computed(() => this.query().filtros?.['desde'] ?? '');
  protected readonly hasta = computed(() => this.query().filtros?.['hasta'] ?? '');
  protected readonly rangoInvalido = computed(() => rangoInvalido(this.query()));

  protected readonly lista = httpResource<Paginado<VentaFilaDto>>(() =>
    this.rangoInvalido() ? undefined : this.api.pendientesUrl(conInstantes(this.consulta())),
  );

  // --- Plazo de facturación --------------------------------------------------------------------
  protected readonly plazos = PLAZOS;
  protected readonly plazo = computed(() => this.query().filtros?.['plazo'] ?? 'todas');

  /** «Fuera de plazo» son las ventas de los meses anteriores: se consultan con la fecha final del listado. */
  private readonly consulta = computed<PageQuery>(() => {
    const { plazo, ...filtros } = this.query().filtros ?? {};
    if (plazo === 'fuera') {
      const limite = ultimoDiaFueraDePlazo();
      if (!filtros['hasta'] || filtros['hasta'] > limite) filtros['hasta'] = limite;
    }
    return { ...this.query(), filtros };
  });

  /** Cuántas ventas quedaron fuera de plazo, sin los filtros del listado. */
  private readonly fueraDePlazo = httpResource<Paginado<VentaFilaDto>>(() =>
    this.api.pendientesUrl(
      conInstantes({ pagina: 1, tamanio: 1, filtros: { hasta: ultimoDiaFueraDePlazo() } }),
    ),
  );
  protected readonly avisoPlazo = computed(() => {
    const total = this.fueraDePlazo.hasValue() ? this.fueraDePlazo.value().total : 0;
    if (total === 0) return null;
    return total === 1
      ? {
          titulo: '1 venta está fuera del plazo de facturación.',
          detalle: 'Al facturarla, lleva la fecha de hoy.',
        }
      : {
          titulo: `${total.toLocaleString('es-AR')} ventas están fuera del plazo de facturación.`,
          detalle: 'Al facturarlas, llevan la fecha de hoy.',
        };
  });
  protected readonly limiteDe = (v: VentaFilaDto) => limiteDeFacturacion(v.fecha);
  protected readonly vencida = (v: VentaFilaDto) => fueraDePlazo(v.fecha);

  protected filtrarPlazo(valor: string): void {
    this.query.actualizar({
      filtros: { ...this.query().filtros, plazo: valor === 'fuera' ? valor : '' },
    });
  }

  protected readonly filas = computed<VentaFilaDto[]>(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().total : 0,
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  protected readonly filtrado = computed(
    () => !!this.query().q || FILTROS.some((clave) => !!this.query().filtros?.[clave]),
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  /** La emisión de facturas exige el permiso de registro de ventas; sin él, el listado es de consulta. */
  protected readonly factura = computed(() => this.auth.puede('ventas:registrar'));

  /** Ventas seleccionadas para facturar. Se vacía al cambiar la página o los filtros. */
  protected readonly seleccion = signal<ClaveFila[]>([]);
  protected readonly procesando = signal(false);
  protected readonly resultado = signal<Resultado | null>(null);
  protected readonly errorLote = signal<string | null>(null);

  protected readonly columnas: ColumnaTabla<VentaFilaDto>[] = [
    { clave: 'numero', encabezado: 'Venta', principal: true },
    { clave: 'fecha', encabezado: 'Fecha', ordenable: true },
    { clave: 'cliente', encabezado: 'Comprador' },
    { clave: 'total', encabezado: 'Total', alinear: 'fin', ordenable: true },
    { clave: 'estado', encabezado: 'Estado', secundaria: true },
    { clave: 'plazo', encabezado: 'Plazo' },
  ];
  protected readonly claveFila = (v: VentaFilaDto) => v.id;
  protected readonly descripcionFila = (v: VentaFilaDto) => `la venta ${v.numero}`;
  protected readonly estadoDe = (v: VentaFilaDto) => ESTADO_VENTA[v.estado];
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fecha',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue() || this.rangoInvalido()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 venta' : `${total.toLocaleString('es-AR')} ventas`;
    if (this.filtrado()) {
      return total === 1
        ? '1 venta pendiente coincide con los filtros.'
        : `${cantidad} pendientes coinciden con los filtros.`;
    }
    if (total === 0) return 'Todas las ventas que requieren factura la tienen emitida.';
    return total === 1
      ? '1 venta espera su factura.'
      : `${cantidad} esperan su factura, de la más antigua a la más reciente.`;
  });

  protected readonly textoEmitir = computed(() =>
    this.seleccion().length === 1 ? 'Emitir factura' : 'Emitir facturas',
  );

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
    effect(() => {
      this.query();
      untracked(() => this.seleccion.set([]));
    });
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionFacturacion]]);
  }

  protected buscar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.texto.set(valor);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.query.actualizar({ q: valor }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrar(clave: Filtro, evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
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

  /** Emite la factura de cada venta seleccionada, en el orden del listado y en lotes del tamaño que admite la API. */
  protected emitir(): void {
    const elegidas = new Set(this.seleccion().map(Number));
    const ventas = this.filas().filter((v) => elegidas.has(v.id));
    if (ventas.length === 0 || this.procesando()) return;
    const cantidad = ventas.length === 1 ? 'la factura de 1 venta' : `${ventas.length} facturas`;
    this.dialogo
      .confirmar({
        titulo: ventas.length === 1 ? 'Emitir 1 factura' : `Emitir ${ventas.length} facturas`,
        mensaje: `Se emite ${cantidad}, cada una con los datos del comprador que tiene registrada su venta. Un comprobante emitido solo se anula con una nota de crédito.`,
        accion: this.textoEmitir(),
      })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.facturar(ventas));
  }

  private facturar(ventas: VentaFilaDto[]): void {
    const numeros = new Map(ventas.map((v) => [v.id, v.numero]));
    this.procesando.set(true);
    this.resultado.set(null);
    this.errorLote.set(null);
    from(
      enTramos(
        ventas.map((v) => v.id),
        VENTAS_POR_LOTE,
      ),
    )
      .pipe(
        concatMap((ids) => this.api.facturarLote(ids)),
        toArray(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (lotes) => {
          this.procesando.set(false);
          this.resultado.set({
            emitidas: lotes.reduce((suma, lote) => suma + lote.emitidos.length, 0),
            sinAutorizar: lotes
              .flatMap((lote) => lote.emitidos)
              .filter((factura) => factura.tipoAutorizacion === 'SIN_AUTORIZACION').length,
            rechazos: lotes
              .flatMap((lote) => lote.rechazadas)
              .map((r) => ({
                venta: numeros.get(r.ventaId) ?? `N.º ${r.ventaId}`,
                motivo: textoDeErrorConDetalle(r.code, r.detalle),
              })),
          });
          this.seleccion.set([]);
          this.lista.reload();
          this.fueraDePlazo.reload();
        },
        error: (error: unknown) => {
          // Un lote anterior pudo emitir facturas: el listado se consulta de nuevo para reflejarlo
          this.procesando.set(false);
          this.errorLote.set(textoDeError(codigoDe(error)));
          this.seleccion.set([]);
          this.lista.reload();
        },
      });
  }
}
