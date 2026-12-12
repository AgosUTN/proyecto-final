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
import { filter, switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Estado, estadoDePublicacion } from '@core/estados/estados';
import { ArsPipe } from '@core/formatters/ars.pipe';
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
  ClaveFila,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  InputCampo,
  MenuAcciones,
  OpcionPestana,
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
import { abrirPrecioTienda } from '../components/precio-tienda';
import { fechaBreve } from '../data-access/fechas';
import {
  CategoriaOpcionDto,
  ConexionTiendanubeDto,
  PublicacionFilaDto,
  SincronizacionTiendanubeDto,
} from '../data-access/models/tiendanube.dto';
import { TiendanubeApi } from '../data-access/tiendanube.api';

const ESPERA_BUSQUEDA_MS = 300;
/** Intervalo de actualización de la pantalla mientras se envían productos a la tienda. */
const ACTUALIZACION_ENVIO_MS = 3000;

type Filtro = '' | 'PUBLICADO' | 'PENDIENTE' | 'ERROR' | 'OCULTO' | 'DESVINCULADO' | 'SIN_ENVIAR';
type Conteos = SincronizacionTiendanubeDto['conteos'];

/** Opciones del filtro por estado, con la cantidad de los conteos de la sincronización. */
const FILTROS: {
  valor: Filtro;
  etiqueta: string;
  conteo: keyof Conteos;
  tono?: 'error' | 'adv';
}[] = [
  { valor: '', etiqueta: 'Todos', conteo: 'todos' },
  { valor: 'PUBLICADO', etiqueta: 'Publicados', conteo: 'publicados' },
  { valor: 'PENDIENTE', etiqueta: 'Pendientes', conteo: 'pendientes' },
  { valor: 'ERROR', etiqueta: 'Con error', conteo: 'conError', tono: 'error' },
  { valor: 'OCULTO', etiqueta: 'Ocultos', conteo: 'ocultos' },
  { valor: 'DESVINCULADO', etiqueta: 'Desvinculados', conteo: 'desvinculados', tono: 'adv' },
  { valor: 'SIN_ENVIAR', etiqueta: 'Sin enviar', conteo: 'sinEnviar' },
];

const PESTANAS: OpcionPestana[] = [{ id: 'tiendanube', etiqueta: 'Tiendanube' }];

function textoDe(error: unknown): string {
  return error instanceof ApiError
    ? textoDeErrorConDetalle(error.code, error.detalle)
    : textoDeError('');
}

function plural(cantidad: number, singular: string, varios: string): string {
  return `${cantidad.toLocaleString('es-AR')} ${cantidad === 1 ? singular : varios}`;
}

/**
 * Configuración › Integraciones › Tiendanube (mockups 125 a 131, 134, 139 a 141 y 143): productos agregados a la
 * integración con el precio y el stock que se publican y su estado en la tienda, envío manual de los cambios y precio
 * propio de la tienda (decisiones de implementación, `PUBLICACION_TIENDANUBE`). El filtro, la búsqueda, el orden y la
 * página viven en la URL. Mientras se envían productos, la pantalla se actualiza sola.
 */
@Component({
  selector: 'app-integracion-tiendanube-page',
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
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tiendanube-page.html',
  styleUrl: './integraciones.scss',
})
export default class TiendanubePage {
  private readonly api = inject(TiendanubeApi);
  private readonly router = inject(Router);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly pestanas = PESTANAS;
  protected readonly fecha = fechaBreve;
  protected readonly puedeEnviar = computed(() => this.auth.puede('productos:editar'));
  private readonly puedePrecio = computed(() => this.auth.puede('precios:editar'));

  protected readonly query = pageQueryDesdeUrl({ orden: 'producto' });

  protected readonly conexion = httpResource<Respuesta<ConexionTiendanubeDto>>(
    () => this.api.conexionUrl,
  );
  protected readonly sincronizacion = httpResource<Respuesta<SincronizacionTiendanubeDto>>(
    () => this.api.sincronizacionUrl,
  );
  protected readonly lista = httpResource<Paginado<PublicacionFilaDto>>(() =>
    this.vinculada() ? this.api.publicacionesUrl(this.query()) : undefined,
  );
  protected readonly categorias = httpResource<Paginado<CategoriaOpcionDto>>(() =>
    this.vinculada() ? this.api.categoriasUrl() : undefined,
  );

  protected readonly datosConexion = computed(() =>
    this.conexion.hasValue() ? this.conexion.value().datos : null,
  );
  protected readonly datos = computed(() =>
    this.sincronizacion.hasValue() ? this.sincronizacion.value().datos : null,
  );
  protected readonly vinculada = computed(() => this.datosConexion()?.vinculada === true);
  protected readonly envio = computed(() => this.datos()?.envio ?? null);
  protected readonly opcionesCategoria = computed(() =>
    this.categorias.hasValue() ? this.categorias.value().datos : [],
  );

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() => {
    const error = this.conexion.error() ?? this.sincronizacion.error() ?? this.lista.error();
    return error ? textoDe(error) : null;
  });
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly filtro = computed(() => (this.query().filtros?.['estado'] ?? '') as Filtro);
  protected readonly categoria = computed(() => this.query().filtros?.['categoriaId'] ?? '');
  protected readonly filtrado = computed(() => !!this.query().q || !!this.categoria());
  protected readonly opcionesFiltro = computed<OpcionSegmentado[]>(() => {
    const conteos = this.datos()?.conteos;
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

  protected readonly seleccion = signal<ClaveFila[]>([]);
  protected readonly procesando = signal(false);

  protected readonly columnas: ColumnaTabla<PublicacionFilaDto>[] = [
    { clave: 'producto', encabezado: 'Producto', ordenable: true, principal: true },
    {
      clave: 'categoria',
      encabezado: 'Categoría',
      secundaria: true,
      ocultaEnTablet: true,
      valor: (p) => p.categoria,
    },
    { clave: 'variantes', encabezado: 'Variantes', alinear: 'fin', ocultaEnTablet: true },
    { clave: 'precio', encabezado: 'Precio publicado', alinear: 'fin' },
    { clave: 'stock', encabezado: 'Stock publicado', alinear: 'fin' },
    { clave: 'estado', encabezado: 'Estado en la tienda' },
    {
      clave: 'fechaSincronizacion',
      encabezado: 'Última sincronización',
      ordenable: true,
      secundaria: true,
      ocultaEnTablet: true,
    },
  ];
  protected readonly claveFila = (p: PublicacionFilaDto) => p.productoId;
  protected readonly descripcionFila = (p: PublicacionFilaDto) => p.nombre;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'producto',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    const conexion = this.datosConexion();
    const datos = this.datos();
    if (!conexion || !datos) return null;
    if (!conexion.vinculada)
      return 'Servicios externos conectados con el sistema. La tienda online todavía no está vinculada.';
    const tienda = `La tienda ${conexion.nombreTienda} está vinculada`;
    if (datos.envio)
      return `${tienda}. Se están enviando a la tienda los datos de los productos solicitados.`;
    const c = datos.conteos;
    if (c.todos === 0)
      return `${tienda}. Ningún producto está agregado a la integración: se agregan desde Productos.`;
    const frecuencia =
      datos.automatica && datos.frecuenciaMinutos
        ? ` y se sincroniza ${datos.frecuenciaMinutos === 1 ? 'cada minuto' : datos.frecuenciaMinutos === 60 ? 'cada hora' : `cada ${datos.frecuenciaMinutos} minutos`}.`
        : '. La sincronización automática está desactivada: los cambios se envían desde esta pantalla.';
    const partes = [
      c.pendientes ? plural(c.pendientes, 'pendiente de envío', 'pendientes de envío') : null,
      c.sinEnviar ? `${c.sinEnviar.toLocaleString('es-AR')} sin enviar` : null,
      c.conError ? `${c.conError.toLocaleString('es-AR')} con error` : null,
    ].filter((p): p is string => p !== null);
    const detalle = partes.length
      ? `; ${partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`}`
      : '';
    return `${tienda}${frecuencia} ${plural(c.publicados, 'producto publicado', 'productos publicados')}${detalle}.`;
  });

  /** Datos del panel de estado de la integración. */
  protected readonly resumen = computed(() => {
    const datos = this.datos();
    if (!datos) return null;
    const enCurso = datos.envio !== null;
    const frecuencia =
      datos.frecuenciaMinutos === 1
        ? 'cada minuto'
        : datos.frecuenciaMinutos === 60
          ? 'cada hora'
          : `cada ${datos.frecuenciaMinutos} minutos`;
    return {
      automatica: datos.automatica && datos.frecuenciaMinutos ? `Activa, ${frecuencia}` : null,
      ultima: enCurso
        ? 'En curso'
        : datos.ultimaEjecucion
          ? fechaBreve(datos.ultimaEjecucion)
          : 'Sin sincronizaciones',
      proxima: enCurso
        ? 'Al terminar el envío'
        : datos.proximaEjecucion
          ? fechaBreve(datos.proximaEjecucion)
          : 'Sin programar',
      stock: datos.stockSeguridad
        ? `${plural(datos.stockSeguridad, 'unidad', 'unidades')} por variante`
        : 'Sin stock de seguridad',
    };
  });

  /** Acciones de cada fila, calculadas una vez por página. */
  protected readonly acciones = computed(() => {
    const enviar = this.puedeEnviar();
    const precio = this.puedePrecio();
    return new Map<number, AccionMenu[]>(
      this.filas().map((p) => [
        p.productoId,
        [
          {
            etiqueta: 'Ver producto',
            alHacer: () => void this.router.navigate(['/inventario/productos', p.productoId]),
          },
          ...(precio
            ? [{ etiqueta: 'Editar precio en la tienda', alHacer: () => this.editarPrecio(p) }]
            : []),
          ...(enviar
            ? [{ etiqueta: 'Actualizar en la tienda', alHacer: () => this.enviar([p.productoId]) }]
            : []),
          ...(p.url && p.estado === 'PUBLICADO'
            ? [
                {
                  etiqueta: 'Ver en la tienda',
                  alHacer: () => window.open(p.url!, '_blank', 'noopener'),
                },
              ]
            : []),
          ...(enviar
            ? [
                {
                  etiqueta: 'Quitar de Tiendanube',
                  peligro: true,
                  separada: true,
                  alHacer: () => this.quitar(p),
                },
              ]
            : []),
        ],
      ]),
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
    effect(() => {
      this.query();
      untracked(() => this.seleccion.set([]));
    });

    // Mientras se envían productos, la pantalla se actualiza sola
    effect((alLimpiar) => {
      if (!this.envio()) return;
      const intervalo = setInterval(() => {
        this.sincronizacion.reload();
        this.lista.reload();
      }, ACTUALIZACION_ENVIO_MS);
      alLimpiar(() => clearInterval(intervalo));
    });

    // Al terminar el envío, una última actualización del listado
    let enCurso = false;
    effect(() => {
      const envio = this.envio();
      if (enCurso && !envio) untracked(() => this.lista.reload());
      enCurso = envio !== null;
    });
  }

  protected estadoDe(p: PublicacionFilaDto): Estado {
    return estadoDePublicacion(p.estado, p.pendiente);
  }

  /** Detalle del estado: el motivo del error, por qué está oculto o desvinculado, o cuándo se agregó. */
  protected detalleDe(p: PublicacionFilaDto): string | null {
    switch (p.estado) {
      case 'ERROR':
        return p.ultimoError;
      case 'OCULTO':
        return p.activo ? null : 'Producto inactivo';
      case 'DESVINCULADO':
        return 'Eliminado en Tiendanube';
      case 'SIN_ENVIAR':
        return fechaBreve(p.fechaAgregado).startsWith('Hoy')
          ? `Agregado ${fechaBreve(p.fechaAgregado).replace('Hoy', 'hoy')}`
          : `Agregado el ${fechaBreve(p.fechaAgregado)}`;
      case 'PUBLICANDO':
        return 'Enviando a la tienda';
      default:
        return p.pendiente && this.envio() ? 'En la cola de envío' : null;
    }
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

  protected filtrarCategoria(evento: Event): void {
    this.query.actualizar({
      filtros: { ...this.query().filtros, categoriaId: (evento.target as HTMLSelectElement).value },
    });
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

  protected recargar(): void {
    this.conexion.reload();
    this.sincronizacion.reload();
    this.lista.reload();
  }

  /** Envía los datos actuales de todos los productos agregados, después de confirmarlo. */
  protected actualizarTodos(): void {
    const total = this.datos()?.conteos.todos ?? 0;
    this.dialogo
      .confirmar({
        titulo: 'Actualizar todos los productos',
        mensaje: `Se envían a Tiendanube los datos actuales de ${total === 1 ? 'el producto agregado' : `los ${total.toLocaleString('es-AR')} productos agregados`} a la integración, incluidos los que todavía no se enviaron y los ocultos. El envío se realiza en segundo plano, de a un producto, y puede demorar varios minutos. Los productos sin cambios no se envían nuevamente.`,
        accion: 'Actualizar todos',
      })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.enviar());
  }

  protected actualizarSeleccion(): void {
    this.enviar(this.seleccion().map(Number));
  }

  /** Solicita el envío en segundo plano de los productos indicados o, sin ellos, de todos. */
  private enviar(productoIds?: number[]): void {
    if (this.procesando()) return;
    this.procesando.set(true);
    this.errorAccion.set(null);
    this.api
      .enviar(productoIds)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (solicitados) => {
          this.procesando.set(false);
          this.seleccion.set([]);
          this.toasts.exito(
            solicitados === 1
              ? 'Envío solicitado: 1 producto se actualiza en segundo plano.'
              : `Envío solicitado: ${solicitados.toLocaleString('es-AR')} productos se actualizan en segundo plano.`,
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

  private editarPrecio(p: PublicacionFilaDto): void {
    abrirPrecioTienda(this.dialogo, {
      nombre: p.nombre,
      codigoInterno: p.codigoInterno,
      precioVenta: p.precioVenta,
      precioTienda: p.precioTienda,
      guardar: (precio) => this.api.guardarPrecio(p.productoId, precio),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toasts.exito('Precio guardado.');
        this.sincronizacion.reload();
        this.lista.reload();
      });
  }

  private quitar(p: PublicacionFilaDto): void {
    const publicado = p.estado !== 'SIN_ENVIAR' && p.estado !== 'DESVINCULADO';
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Quitar de Tiendanube',
        mensaje: publicado
          ? `«${p.nombre}» deja de sincronizarse y se elimina de la tienda online. El producto se conserva en el sistema y puede agregarse nuevamente.`
          : `«${p.nombre}» deja de estar agregado a la integración. El producto se conserva en el sistema y puede agregarse nuevamente.`,
        accion: 'Quitar de Tiendanube',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.quitar(p.productoId)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Producto quitado de Tiendanube.');
          this.sincronizacion.reload();
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDe(error)),
      });
  }
}
