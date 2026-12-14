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
import { filter, switchMap } from 'rxjs';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { Estado, estadoDeAutorizacion } from '@core/estados/estados';
import { NOMBRE_TIPO_COMPROBANTE, NOMBRE_TIPO_DOCUMENTO } from '@core/estados/nombres';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { CuitPipe } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
import { pageQueryDesdeUrl } from '@shared/data-access/page-query';
import { conInstantes, rangoInvalido } from '@shared/data-access/rango-fechas';
import {
  AccionMenu,
  AccionesFila,
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  InputCampo,
  MenuAcciones,
  OrdenTabla,
  Paginador,
  Pestanas,
  Sello,
  Tabla,
  ToastService,
} from '@shared/ui';
import { FacturacionApi } from '../data-access/facturacion.api';
import { ComprobanteFilaDto } from '../data-access/models/facturacion.dto';
import { RUTA_SECCION, SECCIONES_FACTURACION, SeccionFacturacion } from '../facturacion.secciones';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['tipo', 'tipoAutorizacion', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];

/** Opciones del filtro por autorización de ARCA (RNS-CMP-06). */
const AUTORIZACIONES: [NonNullable<ComprobanteFilaDto['tipoAutorizacion']>, string][] = [
  ['CAE', 'Autorizados con CAE'],
  ['CAEA', 'Autorizados con CAEA'],
  ['SIN_AUTORIZACION', 'Pendientes de autorización'],
];

/** Una factura autorizada admite notas de crédito mientras conserve un saldo sin acreditar. */
function admiteNota(c: ComprobanteFilaDto): boolean {
  return c.tipo === 'FACTURA' && c.tipoAutorizacion !== 'SIN_AUTORIZACION' && !!c.saldo;
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Comprobantes emitidos (patrón Listado, mockup 02): tickets, facturas y notas, del más reciente al más antiguo, con
 * su receptor, su venta y su autorización de ARCA. Cada comprobante abre su PDF. Los filtros viven en la URL. La
 * autorización de un comprobante pendiente se solicita de nuevo desde su fila.
 */
@Component({
  selector: 'app-comprobantes-page',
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
    InputCampo,
    Sello,
    ArsPipe,
    CuitPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './comprobantes-page.html',
  styleUrl: './facturacion-page.scss',
})
export default class ComprobantesPage {
  private readonly api = inject(FacturacionApi);
  private readonly auth = inject(AuthStore);
  private readonly toasts = inject(ToastService);
  private readonly dialogo = inject(DialogoService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_FACTURACION;
  protected readonly query = pageQueryDesdeUrl({ tamanio: 10, orden: 'fecha', direccion: 'desc' });

  protected readonly desde = computed(() => this.query().filtros?.['desde'] ?? '');
  protected readonly hasta = computed(() => this.query().filtros?.['hasta'] ?? '');
  protected readonly rangoInvalido = computed(() => rangoInvalido(this.query()));

  protected readonly lista = httpResource<Paginado<ComprobanteFilaDto>>(() =>
    this.rangoInvalido() ? undefined : this.api.comprobantesUrl(conInstantes(this.query())),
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

  protected readonly opcionesTipo = Object.entries(NOMBRE_TIPO_COMPROBANTE);
  protected readonly opcionesAutorizacion = AUTORIZACIONES;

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
    { clave: 'fecha', encabezado: 'Emisión', ordenable: true },
    { clave: 'receptor', encabezado: 'Receptor' },
    { clave: 'venta', encabezado: 'Venta', secundaria: true },
    { clave: 'total', encabezado: 'Importe', alinear: 'fin', ordenable: true },
    { clave: 'autorizacion', encabezado: 'Autorización de ARCA', secundaria: true },
  ];
  protected readonly claveFila = (c: ComprobanteFilaDto) => c.id;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fecha',
    direccion: this.query().direccion ?? 'desc',
  }));

  /** Tipo y letra del comprobante. En la tabla va separado del número, que no se corta en dos renglones. */
  protected readonly tipoDe = (c: ComprobanteFilaDto) =>
    `${NOMBRE_TIPO_COMPROBANTE[c.tipo]}${c.letra === 'NO_APLICA' ? '' : ` ${c.letra}`}`;
  /** «Factura B 0001-00000012»: el tipo, su letra si la tiene y el número completo. */
  protected readonly denominacionDe = (c: ComprobanteFilaDto) =>
    `${this.tipoDe(c)} ${c.numeroCompleto}`;
  protected readonly documentoDe = (c: ComprobanteFilaDto) =>
    c.tipoDocumentoReceptor
      ? `${NOMBRE_TIPO_DOCUMENTO[c.tipoDocumentoReceptor]} ${c.numeroDocumentoReceptor}`
      : '';
  protected readonly urlDe = (c: ComprobanteFilaDto) => this.api.urlDeComprobante(c.id);
  protected readonly autorizacionDe = (c: ComprobanteFilaDto): Estado =>
    estadoDeAutorizacion(c.tipoAutorizacion, c.motivoRechazoAutorizacion);

  /** Comprobante cuya autorización se está solicitando o que se está anulando. */
  protected readonly autorizando = signal<number | null>(null);
  protected readonly errorAccion = signal<string | null>(null);
  protected readonly tituloErrorAccion = signal('El comprobante no se autorizó.');

  /**
   * Acciones de un comprobante pendiente: quien registra ventas solicita de nuevo su autorización y quien cancela ventas
   * lo anula.
   */
  protected readonly acciones = computed(() => {
    const ocupado = this.autorizando() !== null;
    const reintentar = this.auth.puede('ventas:registrar');
    const anular = this.auth.puede('ventas:cancelar');
    return new Map<number, AccionMenu[]>(
      this.filas()
        .map((c): [number, AccionMenu[]] => [
          c.id,
          [
            ...(anular && admiteNota(c)
              ? [
                  {
                    etiqueta: 'Emitir nota de crédito',
                    alHacer: () =>
                      void this.router.navigate(['/ventas', c.ventaId, 'nota-de-credito']),
                  },
                ]
              : []),
            ...(reintentar && c.tipoAutorizacion === 'SIN_AUTORIZACION'
              ? [
                  {
                    etiqueta: 'Reintentar autorización',
                    deshabilitada: ocupado,
                    alHacer: () => this.autorizar(c),
                  },
                ]
              : []),
            ...(anular && c.tipoAutorizacion === 'SIN_AUTORIZACION'
              ? [
                  {
                    etiqueta: 'Anular',
                    peligro: true,
                    deshabilitada: ocupado,
                    alHacer: () => this.anular(c),
                  },
                ]
              : []),
          ],
        ])
        .filter(([, acciones]) => acciones.length > 0),
    );
  });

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
    if (total === 0) return 'El sistema todavía no registra comprobantes emitidos.';
    return total === 1
      ? '1 comprobante emitido, con su receptor y su autorización.'
      : `${cantidad} emitidos entre tickets, facturas y notas, del más reciente al más antiguo.`;
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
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

  /**
   * Anula el comprobante pendiente, con confirmación. El listado se consulta de nuevo también ante un error: si ARCA lo
   * había autorizado, la API registró su CAE.
   */
  private anular(comprobante: ComprobanteFilaDto): void {
    if (this.autorizando() !== null) return;
    this.errorAccion.set(null);
    const denominacion = this.denominacionDe(comprobante);
    const factura = comprobante.tipo === 'FACTURA';
    this.dialogo
      .confirmar({
        titulo: 'Anular comprobante',
        mensaje:
          `Se anulará ${denominacion}, que ARCA no autorizó. Los comprobantes pendientes posteriores de la misma ` +
          'numeración tomarán el número anterior. ' +
          (factura
            ? 'La venta quedará pendiente de facturación.'
            : 'La nota de crédito podrá emitirse de nuevo desde el detalle de la venta.'),
        accion: 'Anular comprobante',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.autorizando.set(comprobante.id);
          return this.api.anular(comprobante.id);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.autorizando.set(null);
          this.toasts.exito('Comprobante anulado.');
          this.lista.reload();
        },
        error: (error: unknown) => {
          this.autorizando.set(null);
          this.tituloErrorAccion.set('El comprobante no se anuló.');
          this.errorAccion.set(textoDeError(codigoDe(error)));
          this.lista.reload();
        },
      });
  }

  /**
   * Solicita a ARCA la autorización del comprobante. El listado se consulta de nuevo también ante un error: la API
   * pudo autorizar comprobantes anteriores o registrar el motivo de un rechazo.
   */
  private autorizar(comprobante: ComprobanteFilaDto): void {
    if (this.autorizando() !== null) return;
    this.autorizando.set(comprobante.id);
    this.errorAccion.set(null);
    this.api
      .autorizar(comprobante.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.autorizando.set(null);
          this.toasts.exito('Comprobante autorizado.');
          this.lista.reload();
        },
        error: (error: unknown) => {
          this.autorizando.set(null);
          this.tituloErrorAccion.set('El comprobante no se autorizó.');
          this.errorAccion.set(
            textoDeErrorConDetalle(
              codigoDe(error),
              error instanceof ApiError ? error.detalle : null,
            ),
          );
          this.lista.reload();
        },
      });
  }
}
