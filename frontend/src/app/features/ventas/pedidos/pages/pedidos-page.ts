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
import { ESTADO_PEDIDO } from '@core/estados/estados';
import { NOMBRE_OPERADOR } from '@core/estados/nombres';
import { localidadYProvincia } from '@core/formatters/direccion';
import { FechaPipe } from '@core/formatters/fecha.pipe';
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
import { PedidoFilaDto } from '../data-access/models/pedidos.dto';
import { PedidosApi } from '../data-access/pedidos.api';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['estado', 'operadorLogistico'] as const;
type Filtro = (typeof FILTROS)[number];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Pedidos de las ventas con envío (patrón Listado, mockup 02; CUU2.2), del que vence primero al último. Los filtros, la
 * búsqueda, el orden y la página viven en la URL. Cada pedido abre su detalle, donde se prepara, se despacha y se
 * registra su entrega.
 */
@Component({
  selector: 'app-pedidos-page',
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
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pedidos-page.html',
  styleUrl: './pedidos-page.scss',
})
export default class PedidosPage {
  private readonly api = inject(PedidosApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly query = pageQueryDesdeUrl({ orden: 'fechaEntregaEstimada', direccion: 'asc' });
  protected readonly lista = httpResource<Paginado<PedidoFilaDto>>(() =>
    this.api.listarUrl(this.query()),
  );

  protected readonly filas = computed<PedidoFilaDto[]>(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  protected readonly estadoDe = (p: PedidoFilaDto) => ESTADO_PEDIDO[p.estado];
  protected readonly lugarDe = (p: PedidoFilaDto) => localidadYProvincia(p.localidad, p.provincia);
  protected readonly operadorDe = (p: PedidoFilaDto) =>
    p.operadorLogistico ? NOMBRE_OPERADOR[p.operadorLogistico] : null;

  protected readonly opcionesEstado = Object.entries(ESTADO_PEDIDO).map(
    ([valor, estado]) => [valor, estado.texto] as const,
  );
  protected readonly opcionesOperador = Object.entries(NOMBRE_OPERADOR);

  protected filtro(clave: Filtro): string {
    return this.query().filtros?.[clave] ?? '';
  }
  protected readonly filtrado = computed(
    () => !!this.query().q || FILTROS.some((clave) => !!this.query().filtros?.[clave]),
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<PedidoFilaDto>[] = [
    { clave: 'venta', encabezado: 'Venta', principal: true, ordenable: true },
    { clave: 'destinatario', encabezado: 'Destinatario', ordenable: true },
    { clave: 'fechaEntregaEstimada', encabezado: 'Entrega estimada', ordenable: true },
    { clave: 'operador', encabezado: 'Operador', secundaria: true },
    {
      clave: 'unidades',
      encabezado: 'Unidades',
      alinear: 'fin',
      secundaria: true,
      valor: (p) => p.unidades,
    },
    {
      clave: 'bultos',
      encabezado: 'Bultos',
      alinear: 'fin',
      secundaria: true,
      valor: (p) => p.bultos,
    },
    { clave: 'estado', encabezado: 'Estado', ordenable: true },
  ];
  protected readonly claveFila = (p: PedidoFilaDto) => p.id;
  protected readonly descripcionFila = (p: PedidoFilaDto) => `el pedido de la venta ${p.venta}`;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fechaEntregaEstimada',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 pedido' : `${total.toLocaleString('es-AR')} pedidos`;
    if (this.filtrado()) {
      return total === 1
        ? '1 pedido coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    }
    if (total === 0) return 'El sistema todavía no registra pedidos.';
    return `${cantidad} de las ventas con envío, del que vence primero al último.`;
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
