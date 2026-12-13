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
import { Router, RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { ESTADO_COMPRA_TIENDA, Estado } from '@core/estados/estados';
import { NOMBRE_MEDIO } from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle } from '@core/http/error-catalog';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { pageQueryDesdeUrl } from '@shared/data-access/page-query';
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
  OpcionSegmentado,
  OrdenTabla,
  Paginador,
  Pestanas,
  Segmentado,
  Sello,
  Skeleton,
  Tabla,
  ToastService,
} from '@shared/ui';
import { EstadoIntegracion } from '../components/estado-integracion';
import { fechaBreve } from '../data-access/fechas';
import {
  CompraTiendaDto,
  ConexionTiendanubeDto,
  EstadoCompraTienda,
  ResultadoImportacionDto,
  SincronizacionTiendanubeDto,
} from '../data-access/models/tiendanube.dto';
import { TiendanubeApi } from '../data-access/tiendanube.api';
import {
  PESTANAS_INTEGRACIONES,
  RUTA_SECCION_TIENDANUBE,
  SECCIONES_TIENDANUBE,
  SeccionTiendanube,
  plural,
  textoFrecuencia,
} from '../tiendanube.secciones';

const ESPERA_BUSQUEDA_MS = 300;

type Filtro = '' | EstadoCompraTienda;
type Conteos = SincronizacionTiendanubeDto['conteosCompras'];

/** Opciones del filtro por estado, con la cantidad de los conteos de la sincronización. */
const FILTROS: { valor: Filtro; etiqueta: string; conteo: keyof Conteos; tono?: 'error' }[] = [
  { valor: '', etiqueta: 'Todas', conteo: 'todas' },
  { valor: 'PENDIENTE_PAGO', etiqueta: 'Pendientes de pago', conteo: 'pendientes' },
  { valor: 'PAGADA', etiqueta: 'Pagadas', conteo: 'pagadas' },
  { valor: 'CON_PROBLEMA', etiqueta: 'Con problema', conteo: 'conProblema', tono: 'error' },
  { valor: 'CANCELADA', etiqueta: 'Canceladas', conteo: 'canceladas' },
  { valor: 'DESCARTADA', etiqueta: 'Descartadas', conteo: 'descartadas' },
];

/** Forma de entrega de una compra. */
export const NOMBRE_ENTREGA: Record<CompraTiendaDto['entrega'], string> = {
  ENVIO: 'Envío a domicilio',
  RETIRO: 'Retiro en el local',
};

function textoDe(error: unknown): string {
  return error instanceof ApiError
    ? textoDeErrorConDetalle(error.code, error.detalle)
    : textoDeError('');
}

/** Documento del comprador: «DNI 30123456» o «CUIT 20-31456789-3». */
export function documentoDe(documento: string | null): string | null {
  if (!documento) return null;
  return documento.length === 11 ? `CUIT ${formatearCuit(documento)}` : `DNI ${documento}`;
}

/** Resultado de una importación para la notificación (mockup 161). */
export function textoImportacion(r: ResultadoImportacionDto): string {
  const partes = [
    r.registradas
      ? plural(r.registradas, 'registrada como venta', 'registradas como ventas')
      : null,
    r.actualizadas ? plural(r.actualizadas, 'actualizada', 'actualizadas') : null,
    r.conProblema ? `${r.conProblema.toLocaleString('es-AR')} con problema` : null,
  ].filter((p): p is string => p !== null);
  if (!partes.length) return 'Importación completada, sin compras nuevas ni modificadas.';
  const lista =
    partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
  return `Compras importadas: ${lista}.`;
}

/**
 * Configuración › Integraciones › Tiendanube › Compras de la tienda (mockups 148 a 154 y 161): las compras de la tienda
 * importadas como ventas, con su estado, el motivo de las que tienen un problema y la venta que registraron
 * (decisiones de implementación, `COMPRA_TIENDANUBE`). El filtro, la búsqueda, el orden y la página viven en la URL.
 */
@Component({
  selector: 'app-compras-tiendanube-page',
  imports: [
    RouterLink,
    Cabecera,
    Pestanas,
    Segmentado,
    Tabla,
    CeldaTabla,
    AccionesFila,
    Paginador,
    MenuAcciones,
    EstadoVacio,
    Alerta,
    Boton,
    InputCampo,
    Sello,
    Skeleton,
    ArsPipe,
    EstadoIntegracion,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './compras-page.html',
  styleUrl: './integraciones.scss',
})
export default class ComprasPage {
  private readonly api = inject(TiendanubeApi);
  private readonly router = inject(Router);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly pestanas = PESTANAS_INTEGRACIONES;
  protected readonly secciones = SECCIONES_TIENDANUBE;
  protected readonly fecha = fechaBreve;
  protected readonly documento = documentoDe;
  protected readonly entrega = NOMBRE_ENTREGA;
  protected readonly medio = NOMBRE_MEDIO;
  private readonly puedeDescartar = computed(() => this.auth.puede('ventas:cancelar'));
  private readonly puedeEditar = computed(() => this.auth.puede('ventas:editar'));

  protected readonly query = pageQueryDesdeUrl({ tamanio: 10, orden: 'fecha', direccion: 'desc' });

  protected readonly conexion = httpResource<Respuesta<ConexionTiendanubeDto>>(
    () => this.api.conexionUrl,
  );
  protected readonly sincronizacion = httpResource<Respuesta<SincronizacionTiendanubeDto>>(
    () => this.api.sincronizacionUrl,
  );
  protected readonly lista = httpResource<Paginado<CompraTiendaDto>>(() =>
    this.conListado() ? this.api.comprasUrl(this.query()) : undefined,
  );

  protected readonly datosConexion = computed(() =>
    this.conexion.hasValue() ? this.conexion.value().datos : null,
  );
  protected readonly datos = computed(() =>
    this.sincronizacion.hasValue() ? this.sincronizacion.value().datos : null,
  );
  protected readonly vinculada = computed(() => this.datosConexion()?.vinculada === true);
  protected readonly importa = computed(() => this.datos()?.importarCompras === true);
  /** El listado se muestra si la importación está activa o si ya se importaron compras. */
  protected readonly conListado = computed(
    () => this.vinculada() && (this.importa() || (this.datos()?.conteosCompras.todas ?? 0) > 0),
  );
  protected readonly conProblema = computed(() => this.datos()?.conteosCompras.conProblema ?? 0);

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() => {
    const error = this.conexion.error() ?? this.sincronizacion.error() ?? this.lista.error();
    return error ? textoDe(error) : null;
  });
  protected readonly errorAccion = signal<string | null>(null);
  protected readonly importando = signal(false);
  protected readonly procesando = signal(false);

  protected readonly filtro = computed(() => (this.query().filtros?.['estado'] ?? '') as Filtro);
  protected readonly filtroEntrega = computed(() => this.query().filtros?.['entrega'] ?? '');
  protected readonly filtrado = computed(() => !!this.query().q || !!this.filtroEntrega());
  protected readonly opcionesFiltro = computed<OpcionSegmentado[]>(() => {
    const conteos = this.datos()?.conteosCompras;
    return FILTROS.map((f) => ({
      valor: f.valor,
      etiqueta: f.etiqueta,
      cuenta: conteos ? conteos[f.conteo] : null,
      tono: f.tono && conteos && conteos[f.conteo] > 0 ? f.tono : undefined,
    }));
  });

  /** Texto del buscador. Solo lo cambia quien escribe, para no pisar lo que se está tecleando. */
  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<CompraTiendaDto>[] = [
    { clave: 'fecha', encabezado: 'Compra', ordenable: true, principal: true },
    { clave: 'comprador', encabezado: 'Comprador' },
    {
      clave: 'entrega',
      encabezado: 'Entrega',
      secundaria: true,
      ocultaEnTablet: true,
      valor: (c) => NOMBRE_ENTREGA[c.entrega],
    },
    {
      clave: 'medioPago',
      encabezado: 'Medio de pago',
      secundaria: true,
      ocultaEnTablet: true,
      valor: (c) => NOMBRE_MEDIO[c.medioPago],
    },
    { clave: 'total', encabezado: 'Total', ordenable: true, alinear: 'fin' },
    { clave: 'venta', encabezado: 'Venta' },
    { clave: 'estado', encabezado: 'Estado' },
  ];
  protected readonly claveFila = (c: CompraTiendaDto) => c.id;
  protected readonly descripcionFila = (c: CompraTiendaDto) => `Compra n.º ${c.numero}`;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fecha',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    const conexion = this.datosConexion();
    const datos = this.datos();
    if (!conexion || !datos) return null;
    if (!conexion.vinculada)
      return 'Servicios externos conectados con el sistema. La tienda online todavía no está vinculada.';
    const tienda = `La tienda ${conexion.nombreTienda} está vinculada`;
    if (!datos.importarCompras) return `${tienda}. La importación de compras está desactivada.`;
    const atencion = this.conProblema()
      ? ` ${plural(this.conProblema(), 'compra requiere atención', 'compras requieren atención')}.`
      : '';
    // Las compras se importan con la frecuencia de la sincronización automática; sin ella, solo a pedido
    if (!datos.automatica || !datos.frecuenciaMinutos)
      return `${tienda}. La sincronización automática está desactivada: las compras se importan desde esta pantalla.${atencion}`;
    return `${tienda} y sus compras se importan ${textoFrecuencia(datos.frecuenciaMinutos)}.${atencion}`;
  });

  /** Acciones de cada fila, calculadas una vez por página. */
  protected readonly acciones = computed(() => {
    const descartar = this.puedeDescartar();
    const editar = this.puedeEditar();
    return new Map<number, AccionMenu[]>(
      this.filas().map((c) => {
        const problema = c.estado === 'CON_PROBLEMA';
        return [
          c.id,
          [
            // Sin una venta, la compra se completa a mano; con su venta pendiente, se corrige en la venta
            ...(problema && editar
              ? [
                  c.venta
                    ? {
                        etiqueta: 'Editar venta',
                        alHacer: () =>
                          void this.router.navigate(['/ventas', c.venta!.id, 'editar']),
                      }
                    : {
                        etiqueta: 'Completar compra',
                        alHacer: () =>
                          void this.router.navigate(['/ventas/compras', c.id, 'completar']),
                      },
                ]
              : []),
            ...(c.venta
              ? [
                  {
                    etiqueta: `Ver venta ${c.venta.numero}`,
                    alHacer: () => void this.router.navigate(['/ventas', c.venta!.id]),
                  },
                ]
              : []),
            ...(c.url
              ? [
                  {
                    etiqueta: 'Ver en Tiendanube',
                    alHacer: () => window.open(c.url!, '_blank', 'noopener'),
                  },
                ]
              : []),
            ...(problema ? [{ etiqueta: 'Reintentar', alHacer: () => this.reintentar(c) }] : []),
            ...(problema && descartar
              ? [
                  {
                    etiqueta: 'Descartar compra',
                    peligro: true,
                    separada: true,
                    alHacer: () => this.descartar(c),
                  },
                ]
              : []),
          ],
        ];
      }),
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
  }

  protected textoEntrega(c: CompraTiendaDto): string {
    return NOMBRE_ENTREGA[c.entrega];
  }

  protected estadoDe(c: CompraTiendaDto): Estado {
    return ESTADO_COMPRA_TIENDA[c.estado];
  }

  /** Detalle del estado: el motivo del problema, quién la descartó o qué espera la venta. */
  protected detalleDe(c: CompraTiendaDto): string | null {
    if (c.fechaCambioEnTienda && c.estado !== 'CON_PROBLEMA')
      return `Cambió en Tiendanube el ${new FechaPipe().transform(c.fechaCambioEnTienda, 'hora')}, después de editar la venta.`;
    switch (c.estado) {
      case 'CON_PROBLEMA':
        return c.motivo;
      case 'PENDIENTE_PAGO':
        return 'La venta queda pendiente hasta el pago.';
      case 'CANCELADA':
        return 'Cancelada en Tiendanube.';
      case 'DESCARTADA':
        return c.descartadaPor ? `Descartada por ${c.descartadaPor}.` : null;
      default:
        return c.diferencia
          ? `Diferencia de redondeo de ${formatearArs(Math.abs(c.diferencia))} con el importe cobrado.`
          : null;
    }
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION_TIENDANUBE[seccion as SeccionTiendanube]]);
  }

  protected cambiarFiltro(valor: string): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, estado: valor } });
  }

  protected buscar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.texto.set(valor);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.query.actualizar({ q: valor }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrarEntrega(evento: Event): void {
    this.query.actualizar({
      filtros: { ...this.query().filtros, entrega: (evento.target as HTMLSelectElement).value },
    });
  }

  protected quitarFiltros(): void {
    clearTimeout(this.temporizador);
    this.texto.set('');
    const filtros = { ...this.query().filtros };
    delete filtros['entrega'];
    this.query.actualizar({ q: '', filtros });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }

  protected recargar(): void {
    this.conexion.reload();
    this.sincronizacion.reload();
    this.lista.reload();
  }

  /** Importa en el momento las compras modificadas desde la última importación. */
  protected importar(): void {
    if (this.importando()) return;
    this.importando.set(true);
    this.errorAccion.set(null);
    this.api
      .importarCompras()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resultado) => {
          this.importando.set(false);
          this.toasts.exito(textoImportacion(resultado));
          this.sincronizacion.reload();
          this.lista.reload();
        },
        error: (error: unknown) => {
          this.importando.set(false);
          this.errorAccion.set(textoDe(error));
        },
      });
  }

  /** Lee de nuevo la compra en Tiendanube y la procesa, después de resolver su motivo. */
  private reintentar(c: CompraTiendaDto): void {
    if (this.procesando()) return;
    this.procesando.set(true);
    this.errorAccion.set(null);
    this.api
      .reintentarCompra(c.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (compra) => {
          this.procesando.set(false);
          if (compra.estado === 'CON_PROBLEMA')
            this.toasts.error(`La compra n.º ${compra.numero} continúa con problema.`);
          else
            this.toasts.exito(
              compra.venta
                ? `Compra n.º ${compra.numero} registrada como venta ${compra.venta.numero}.`
                : `Compra n.º ${compra.numero} procesada.`,
            );
          this.sincronizacion.reload();
          this.lista.reload();
        },
        error: (error: unknown) => {
          this.procesando.set(false);
          this.errorAccion.set(textoDe(error));
        },
      });
  }

  /** Descarta la compra y cancela su venta pendiente, después de confirmarlo (mockup 151). */
  private descartar(c: CompraTiendaDto): void {
    this.errorAccion.set(null);
    const venta = c.venta
      ? `La compra no se registra como venta y la venta pendiente ${c.venta.numero} se cancela. La compra se conserva`
      : 'La compra no se registra como venta y se conserva';
    this.dialogo
      .confirmar({
        titulo: `Descartar la compra n.º ${c.numero}`,
        mensaje: `${venta} en Tiendanube, donde debe cancelarse y reintegrarse el pago. Acción irreversible.`,
        accion: 'Descartar compra',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.descartarCompra(c.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Compra descartada.');
          this.sincronizacion.reload();
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDe(error)),
      });
  }
}
