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
import { ESTADO_COMPROBANTE_PROVEEDOR } from '@core/estados/estados';
import { NOMBRE_TIPO_COMPROBANTE } from '@core/estados/nombres';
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
} from '@shared/ui';
import { ComprobantesProveedorApi } from '../data-access/comprobantes.api';
import {
  ComprobanteFilaDto,
  ProveedorOpcionDto,
  TipoComprobante,
} from '../data-access/models/comprobante.dto';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['tipo', 'estado', 'proveedorId', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];

const TIPOS: TipoComprobante[] = ['FACTURA', 'NOTA_CREDITO'];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Facturas y notas de crédito de los proveedores (patrón Listado, mockup 02), de la más reciente a la más antigua. La
 * búsqueda, los filtros, el orden y la página viven en la URL. Las acciones que cambian un comprobante están en su
 * ficha, que informa su imputación.
 */
@Component({
  selector: 'app-facturas-page',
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
  templateUrl: './facturas-page.html',
  styleUrl: './facturas-page.scss',
})
export default class FacturasPage {
  private readonly api = inject(ComprobantesProveedorApi);
  private readonly router = inject(Router);

  protected readonly query = pageQueryDesdeUrl({ orden: 'fecha', direccion: 'desc' });
  protected readonly rangoInvalido = computed(() => rangoInvalido(this.query()));

  protected readonly lista = httpResource<Paginado<ComprobanteFilaDto>>(() =>
    this.rangoInvalido() ? undefined : this.api.listarUrl(this.query()),
  );
  protected readonly filas = computed<ComprobanteFilaDto[]>(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().total : 0,
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  private readonly proveedores = httpResource<Paginado<ProveedorOpcionDto>>(() =>
    this.api.proveedoresUrl(),
  );
  protected readonly opcionesProveedor = computed(() =>
    this.proveedores.hasValue() ? this.proveedores.value().datos : [],
  );

  protected readonly opcionesTipo = TIPOS.map(
    (valor) => [valor, NOMBRE_TIPO_COMPROBANTE[valor]] as const,
  );
  protected readonly opcionesEstado = Object.entries(ESTADO_COMPROBANTE_PROVEEDOR).map(
    ([valor, estado]) => [valor, estado.texto] as const,
  );
  protected readonly estadoDe = (c: ComprobanteFilaDto) => ESTADO_COMPROBANTE_PROVEEDOR[c.estado];

  protected filtro(clave: Filtro): string {
    return this.query().filtros?.[clave] ?? '';
  }
  protected readonly filtrado = computed(
    () => !!this.query().q || FILTROS.some((clave) => !!this.query().filtros?.[clave]),
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<ComprobanteFilaDto>[] = [
    { clave: 'numero', encabezado: 'Comprobante', principal: true },
    {
      clave: 'proveedor',
      encabezado: 'Proveedor',
      ordenable: true,
      valor: (c) => c.proveedor,
    },
    { clave: 'fecha', encabezado: 'Emisión', ordenable: true },
    { clave: 'orden', encabezado: 'Orden de compra', secundaria: true },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'total', encabezado: 'Total', alinear: 'fin', ordenable: true },
  ];
  protected readonly claveFila = (c: ComprobanteFilaDto) => c.id;
  protected readonly descripcionFila = (c: ComprobanteFilaDto) =>
    `el comprobante ${c.denominacion}`;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fecha',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue() || this.rangoInvalido()) return null;
    const total = this.total();
    const cantidad =
      total === 1 ? '1 comprobante' : `${total.toLocaleString('es-AR')} comprobantes`;
    if (this.filtrado()) {
      return total === 1
        ? '1 comprobante coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    }
    if (total === 0) return 'El sistema todavía no registra facturas de proveedores.';
    return `${cantidad} de proveedores, con su estado de imputación. Una factura imputada genera sus compromisos de pago.`;
  });

  /** Menú de cada fila: «Ver» y, en una factura vigente, la nota de crédito que la acredita. */
  protected readonly menu = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((c) => {
          const items: AccionMenu[] = [
            {
              etiqueta: 'Ver',
              alHacer: () => void this.router.navigate(['/compras/facturas', c.id, 'ver']),
            },
          ];
          if (c.tipo === 'FACTURA' && c.estado !== 'ANULADO') {
            items.push({
              etiqueta: 'Registrar nota de crédito',
              alHacer: () =>
                void this.router.navigate(['/compras/facturas/nueva'], {
                  queryParams: { factura: c.id },
                }),
            });
          }
          return [c.id, items];
        }),
      ),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.temporizador));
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
