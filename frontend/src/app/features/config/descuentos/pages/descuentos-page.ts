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
import { Observable, filter, switchMap } from 'rxjs';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
import { pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  AccionMenu,
  AccionesFila,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  Icono,
  InputCampo,
  MenuAcciones,
  OpcionSegmentado,
  OrdenTabla,
  Paginador,
  Segmentado,
  Sello,
  Tabla,
  ToastService,
} from '@shared/ui';
import { abrirEditarDescuento } from '../components/editar-descuento';
import { DescuentosApi } from '../data-access/descuentos.api';
import {
  ESTADO_DESCUENTO,
  TEXTO_APLICABLE_A,
  esModificable,
  textoDeAlcance,
  textoDeCantidad,
  textoDeValor,
  textoDeVigencia,
} from '../data-access/descuentos';
import {
  DescuentoAltaDto,
  DescuentoDetalleDto,
  DescuentoFilaDto,
} from '../data-access/models/descuento.dto';

const ESPERA_BUSQUEDA_MS = 300;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Listado de descuentos (patrón Listado): alta, edición y consulta en un drawer, y cancelación desde la fila
 * (decisiones de implementación, DESCUENTO). La búsqueda, el estado, el orden y la página viven en la URL.
 */
@Component({
  selector: 'app-descuentos-page',
  imports: [
    Cabecera,
    Tabla,
    CeldaTabla,
    AccionesFila,
    Paginador,
    MenuAcciones,
    EstadoVacio,
    Boton,
    Icono,
    InputCampo,
    Sello,
    Segmentado,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './descuentos-page.html',
  styleUrl: './descuentos-page.scss',
})
export default class DescuentosPage {
  private readonly api = inject(DescuentosApi);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly query = pageQueryDesdeUrl({ orden: 'fechaInicio', direccion: 'desc' });
  protected readonly lista = httpResource<Paginado<DescuentoFilaDto>>(() =>
    this.api.listarUrl(this.query()),
  );

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  protected readonly estado = computed(() => this.query().filtros?.['estado'] ?? '');
  protected readonly filtrado = computed(() => !!this.query().q || !!this.estado());
  protected readonly opcionesEstado: OpcionSegmentado[] = [
    { valor: '', etiqueta: 'Todos' },
    { valor: 'VIGENTE', etiqueta: 'Vigentes' },
    { valor: 'PROGRAMADO', etiqueta: 'Programados' },
    { valor: 'FINALIZADO', etiqueta: 'Finalizados' },
    { valor: 'CANCELADO', etiqueta: 'Cancelados' },
  ];

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly sello = (d: DescuentoFilaDto) => ESTADO_DESCUENTO[d.estado];
  protected readonly textoAplicable = (d: DescuentoFilaDto) => TEXTO_APLICABLE_A[d.aplicableA];
  protected readonly textoDeAlcance = textoDeAlcance;
  protected readonly textoDeValor = textoDeValor;
  protected readonly textoDeCantidad = textoDeCantidad;

  protected readonly columnas: ColumnaTabla<DescuentoFilaDto>[] = [
    {
      clave: 'nombre',
      encabezado: 'Nombre',
      ordenable: true,
      principal: true,
      valor: (d) => d.nombre,
    },
    { clave: 'alcance', encabezado: 'Alcance', valor: (d) => textoDeAlcance(d) },
    {
      clave: 'valor',
      encabezado: 'Promoción',
      alinear: 'fin',
      ancho: '170px',
      valor: (d) => textoDeValor(d),
    },
    {
      clave: 'cantidadMinimaCompra',
      encabezado: 'Cantidad mínima',
      alinear: 'fin',
      ancho: '150px',
      secundaria: true,
      valor: (d) => textoDeCantidad(d.cantidadMinimaCompra),
    },
    {
      clave: 'fechaInicio',
      encabezado: 'Vigencia',
      ordenable: true,
      ancho: '220px',
      valor: (d) => textoDeVigencia(d),
    },
    { clave: 'estado', encabezado: 'Estado', ancho: '130px' },
  ];
  protected readonly claveFila = (d: DescuentoFilaDto) => d.id;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fechaInicio',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 promoción' : `${total.toLocaleString('es-AR')} promociones`;
    if (this.query().q)
      return total === 1
        ? '1 promoción coincide con la búsqueda.'
        : `${cantidad} coinciden con la búsqueda.`;
    switch (this.estado()) {
      case 'VIGENTE':
        return total === 1
          ? '1 promoción rige hoy en el mostrador y en las redes sociales.'
          : `${cantidad} rigen hoy en el mostrador y en las redes sociales.`;
      case 'PROGRAMADO':
        return total === 1
          ? '1 promoción comienza en los próximos días.'
          : `${cantidad} comienzan en los próximos días.`;
      case 'FINALIZADO':
        return `${cantidad} con la vigencia cumplida.`;
      case 'CANCELADO':
        return total === 1 ? '1 promoción cancelada.' : `${cantidad} canceladas.`;
    }
    if (total === 0) return 'El sistema no tiene promociones registradas.';
    return `${cantidad} en total. Si varias alcanzan a una línea, rige el de mayor beneficio.`;
  });

  protected readonly acciones = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((d) => [
          d.id,
          [
            { etiqueta: 'Ver', alHacer: () => this.abrir(d, true) },
            ...(esModificable(d)
              ? [
                  { etiqueta: 'Editar', alHacer: () => this.abrir(d) },
                  {
                    etiqueta: 'Cancelar promoción',
                    peligro: true,
                    alHacer: () => this.cancelar(d),
                  },
                ]
              : []),
          ],
        ]),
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

  protected filtrarEstado(estado: string): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, estado } });
  }

  protected quitarFiltros(): void {
    clearTimeout(this.temporizador);
    this.texto.set('');
    this.query.actualizar({ q: '', filtros: { ...this.query().filtros, estado: '' } });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }

  protected nuevo(): void {
    this.abrirDrawer(null, (dto) => this.api.crear(dto), 'Promoción creada.');
  }

  /** Carga el detalle (con el registro del alcance) y abre el drawer; con `lectura`, en solo lectura. */
  private abrir(fila: DescuentoFilaDto, lectura = false): void {
    this.api
      .obtener(fila.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (descuento) =>
          this.abrirDrawer(
            descuento,
            (dto) => this.api.actualizar(fila.id, dto),
            'Cambios guardados.',
            lectura,
          ),
        error: (error: unknown) => this.toasts.error(textoDeError(codigoDe(error))),
      });
  }

  private abrirDrawer(
    descuento: DescuentoDetalleDto | null,
    guardar: (dto: DescuentoAltaDto) => Observable<DescuentoDetalleDto>,
    aviso: string,
    lectura = false,
  ): void {
    abrirEditarDescuento(this.dialogo, { descuento, guardar, lectura })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toasts.exito(aviso);
        this.lista.reload();
      });
  }

  private cancelar(d: DescuentoFilaDto): void {
    this.dialogo
      .confirmar({
        titulo: `Cancelar la promoción ${d.nombre}`,
        mensaje:
          'La promoción deja de regir en el acto y no puede reactivarse. Las ventas ya registradas conservan el descuento que aplicaron.',
        accion: 'Cancelar promoción',
        cancelar: 'Volver',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.cancelar(d.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Promoción cancelada.');
          this.lista.reload();
        },
        error: (error: unknown) => this.toasts.error(textoDeError(codigoDe(error))),
      });
  }
}
