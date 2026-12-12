import { HttpResourceRef, httpResource } from '@angular/common/http';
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
import { Observable, catchError, concatMap, filter, from, map, of, switchMap, toArray } from 'rxjs';
import { Estado, estadoDePublicacion } from '@core/estados/estados';
import { AuthStore } from '@core/auth/auth.store';
import { Can } from '@core/auth/can.directive';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeErrorConDetalle } from '@core/http/error-catalog';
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
  Icono,
  InputCampo,
  MenuAcciones,
  OpcionPestana,
  OrdenTabla,
  Paginador,
  Pestanas,
  Sello,
  Tabla,
  ToastService,
} from '@shared/ui';
import { abrirCambiarCategoria } from '../components/cambiar-categoria';
import { fuenteCategoriasHoja } from '../data-access/referencias';
import { AccionMasivaDto } from '../data-access/models/producto-alta.dto';
import { PublicacionResumenDto } from '../data-access/models/producto-detalle.dto';
import { CategoriaOpcionDto, ProveedorOpcionDto } from '../data-access/models/opciones.dto';
import { ProductoFilaDto, TipoProducto } from '../data-access/models/producto-fila.dto';
import { ProductosApi } from '../data-access/productos.api';

const ESPERA_BUSQUEDA_MS = 300;

type Vista = 'todos' | 'activos' | 'inactivos';

/** Filtros de la API para cada pestaña. Los productos nacen inactivos: la vista por defecto los incluye. */
const FILTROS_VISTA: Record<Vista, Record<string, string>> = {
  todos: { incluirInactivos: 'true', activo: '' },
  activos: { incluirInactivos: 'false', activo: '' },
  inactivos: { incluirInactivos: 'true', activo: 'false' },
};

/** Filtros que reducen el resultado dentro de una pestaña. */
const FILTROS_PROPIOS = ['tipo', 'categoriaId', 'proveedorId', 'stock'] as const;

/** Un servicio solo se usa en compras: no genera stock ni tiene precio de venta. */
export const TIPOS_PRODUCTO: { valor: TipoProducto; etiqueta: string }[] = [
  { valor: 'BIEN', etiqueta: 'Bienes' },
  { valor: 'SERVICIO', etiqueta: 'Servicios' },
];

export const NIVELES_STOCK: { valor: string; etiqueta: string }[] = [
  { valor: 'BAJO', etiqueta: 'Bajo el mínimo' },
  { valor: 'SIN_STOCK', etiqueta: 'Sin stock' },
];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Listado de productos (patrón Listado, mockup 02). La vista, la búsqueda, los filtros, el orden y la página viven en
 * la URL. Con `productos:editar`, las filas se seleccionan para cambiar su categoría o desactivarlas en conjunto.
 */
@Component({
  selector: 'app-productos-page',
  imports: [
    RouterLink,
    Can,
    Cabecera,
    Pestanas,
    Tabla,
    CeldaTabla,
    AccionesFila,
    Paginador,
    MenuAcciones,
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
  templateUrl: './productos-page.html',
  styleUrl: './productos-page.scss',
})
export default class ProductosPage {
  private readonly api = inject(ProductosApi);
  private readonly router = inject(Router);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly nivelesStock = NIVELES_STOCK;
  protected readonly tiposProducto = TIPOS_PRODUCTO;
  protected readonly puedeEditar = computed(() => this.auth.puede('productos:editar'));

  protected readonly query = pageQueryDesdeUrl({
    orden: 'nombre',
    filtros: { incluirInactivos: 'true' },
  });
  protected readonly lista = httpResource<Paginado<ProductoFilaDto>>(() =>
    this.api.listarUrl(this.query()),
  );
  protected readonly categorias = httpResource<Paginado<CategoriaOpcionDto>>(() =>
    this.api.categoriasHojaUrl(),
  );
  /** Categoría del cambio masivo (selector de referencia del drawer). */
  private readonly fuenteCategoria = fuenteCategoriasHoja(this.api);
  protected readonly opcionesCategoria = computed(() =>
    this.categorias.hasValue() ? this.categorias.value().datos : [],
  );
  protected readonly proveedores = httpResource<Paginado<ProveedorOpcionDto>>(() =>
    this.api.proveedoresUrl(),
  );
  protected readonly opcionesProveedor = computed(() =>
    this.proveedores.hasValue() ? this.proveedores.value().datos : [],
  );

  /** Cantidad de productos de cada pestaña con la búsqueda y los filtros actuales. */
  private readonly conteoTodos = httpResource<Paginado<ProductoFilaDto>>(() =>
    this.api.listarUrl(this.consultaDeConteo('todos')),
  );
  private readonly conteoActivos = httpResource<Paginado<ProductoFilaDto>>(() =>
    this.api.listarUrl(this.consultaDeConteo('activos')),
  );
  private readonly conteoInactivos = httpResource<Paginado<ProductoFilaDto>>(() =>
    this.api.listarUrl(this.consultaDeConteo('inactivos')),
  );

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));

  /** Estado de la publicación en la tienda online de los bienes de la página. Los servicios no se publican. */
  protected readonly publicaciones = httpResource<Respuesta<PublicacionResumenDto[]>>(() =>
    this.api.publicacionesUrl(
      this.filas()
        .filter((p) => p.tipo === 'BIEN')
        .map((p) => p.id),
    ),
  );
  private readonly estadosTienda = computed(
    () =>
      new Map(
        (this.publicaciones.hasValue() ? this.publicaciones.value().datos : []).map((p) => [
          p.productoId,
          p.estado,
        ]),
      ),
  );
  /** Estado de la publicación de un producto de la página; `null` mientras se consulta. */
  protected estadoTienda(producto: ProductoFilaDto): Estado | null {
    if (!this.publicaciones.hasValue()) return null;
    return estadoDePublicacion(this.estadosTienda().get(producto.id) ?? null);
  }
  /** Avance de la publicación masiva: productos enviados sobre el total. */
  protected readonly avancePublicacion = signal<string | null>(null);
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly vistas = computed<OpcionPestana[]>(() => [
    { id: 'todos', etiqueta: 'Todos', cuenta: this.cuenta(this.conteoTodos) },
    { id: 'activos', etiqueta: 'Activos', cuenta: this.cuenta(this.conteoActivos) },
    { id: 'inactivos', etiqueta: 'Inactivos', cuenta: this.cuenta(this.conteoInactivos) },
  ]);
  protected readonly vista = computed<Vista>(() => {
    const filtros = this.query().filtros ?? {};
    if (filtros['incluirInactivos'] === 'false') return 'activos';
    return filtros['activo'] === 'false' ? 'inactivos' : 'todos';
  });
  protected readonly tipo = computed(() => this.query().filtros?.['tipo'] ?? '');
  protected readonly categoria = computed(() => this.query().filtros?.['categoriaId'] ?? '');
  protected readonly proveedor = computed(() => this.query().filtros?.['proveedorId'] ?? '');
  protected readonly stock = computed(() => this.query().filtros?.['stock'] ?? '');
  protected readonly filtrado = computed(
    () =>
      !!this.query().q ||
      !!this.tipo() ||
      !!this.categoria() ||
      !!this.proveedor() ||
      !!this.stock(),
  );

  /** Texto del buscador. Solo lo cambia quien escribe, para no pisar lo que se está tecleando. */
  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  /** Productos seleccionados para una acción masiva. Se vacía al cambiar la página o los filtros. */
  protected readonly seleccion = signal<ClaveFila[]>([]);
  protected readonly procesando = signal(false);

  protected readonly columnas: ColumnaTabla<ProductoFilaDto>[] = [
    { clave: 'nombre', encabezado: 'Producto', ordenable: true, principal: true },
    { clave: 'categoria', encabezado: 'Categoría', valor: (p) => p.categoria },
    { clave: 'cantidadVariantes', encabezado: 'Variantes', alinear: 'fin' },
    { clave: 'precio', encabezado: 'Precio de venta', alinear: 'fin' },
    { clave: 'stockDisponible', encabezado: 'Stock disponible', alinear: 'fin' },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'tienda', encabezado: 'Tienda online', secundaria: true },
  ];
  protected readonly claveFila = (p: ProductoFilaDto) => p.id;
  protected readonly descripcionFila = (p: ProductoFilaDto) => p.nombre;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'nombre',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 producto' : `${total.toLocaleString('es-AR')} productos`;
    if (this.filtrado()) {
      return total === 1
        ? '1 producto coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    }
    if (total === 0) return 'El catálogo no tiene productos en esta vista.';
    switch (this.vista()) {
      case 'activos':
        return `${cantidad} ${total === 1 ? 'activo' : 'activos'} en el catálogo.`;
      case 'inactivos':
        return `${cantidad} ${total === 1 ? 'inactivo' : 'inactivos'}, pendientes de activación o dados de baja.`;
      default:
        return `${cantidad} en el catálogo, incluidos los inactivos.`;
    }
  });

  /** Acciones de cada fila, calculadas una vez por página. */
  protected readonly acciones = computed(() => {
    const puedeEditar = this.puedeEditar();
    return new Map<number, AccionMenu[]>(
      this.filas().map((p) => [
        p.id,
        [
          {
            etiqueta: 'Ver',
            alHacer: () => void this.router.navigate(['/inventario/productos', p.id, 'ver']),
          },
          ...(puedeEditar
            ? [
                {
                  etiqueta: 'Editar',
                  alHacer: () => void this.router.navigate(['/inventario/productos', p.id]),
                },
                { etiqueta: 'Eliminar', peligro: true, alHacer: () => this.eliminar(p) },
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
  }

  protected cambiarVista(id: string): void {
    this.query.actualizar({
      filtros: { ...this.query().filtros, ...FILTROS_VISTA[id as Vista] },
    });
  }

  protected buscar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.texto.set(valor);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.query.actualizar({ q: valor }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrar(clave: (typeof FILTROS_PROPIOS)[number], evento: Event): void {
    this.query.actualizar({
      filtros: { ...this.query().filtros, [clave]: (evento.target as HTMLSelectElement).value },
    });
  }

  protected quitarFiltros(): void {
    clearTimeout(this.temporizador);
    this.texto.set('');
    const filtros = { ...this.query().filtros };
    for (const clave of FILTROS_PROPIOS) delete filtros[clave];
    this.query.actualizar({ q: '', filtros });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }

  protected cambiarCategoriaSeleccion(): void {
    const ids = this.idsSeleccionados();
    abrirCambiarCategoria(this.dialogo, {
      cantidad: ids.length,
      fuente: this.fuenteCategoria,
    })
      .pipe(
        switchMap((categoriaId) =>
          this.ejecutarMasiva(this.api.cambiarCategoria(ids, categoriaId)),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ actualizados }) =>
          this.terminarMasiva(
            actualizados === 0
              ? 'Los productos seleccionados ya tenían esa categoría.'
              : actualizados === 1
                ? 'Categoría cambiada en 1 producto.'
                : `Categoría cambiada en ${actualizados} productos.`,
          ),
        error: (error: unknown) => this.fallarMasiva(error),
      });
  }

  /**
   * Publica en la tienda online los productos seleccionados, de a uno, para respetar el límite de solicitudes de
   * Tiendanube. Informa cuántos se publicaron y el motivo de cada uno que no se publicó.
   */
  protected publicarSeleccion(): void {
    const seleccionados = this.idsSeleccionados();
    const nombres = new Map(this.filas().map((p) => [p.id, p.nombre]));
    let enviados = 0;
    this.avancePublicacion.set(`0 de ${seleccionados.length}`);
    this.ejecutarPublicacion(seleccionados.length);
    from(seleccionados)
      .pipe(
        concatMap((id) =>
          this.api.publicarEnTienda(id).pipe(
            // Un producto inactivo queda oculto, y uno eliminado en Tiendanube, desvinculado: no cuentan como publicados
            map(({ estado }) =>
              estado === 'PUBLICADO'
                ? null
                : `«${nombres.get(id) ?? id}»: ${
                    estado === 'DESVINCULADO'
                      ? 'El producto ya no existe en Tiendanube. Puede publicarse nuevamente.'
                      : 'El producto está inactivo y se mantiene oculto en la tienda.'
                  }`,
            ),
            catchError((error: unknown) =>
              of(
                `«${nombres.get(id) ?? id}»: ${
                  error instanceof ApiError
                    ? textoDeErrorConDetalle(error.code, error.detalle)
                    : textoDeError('')
                }`,
              ),
            ),
            map((falla) => {
              enviados++;
              this.avancePublicacion.set(`${enviados} de ${seleccionados.length}`);
              return falla;
            }),
          ),
        ),
        toArray(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((resultados) => {
        const fallas = resultados.filter((falla): falla is string => falla !== null);
        const publicados = seleccionados.length - fallas.length;
        this.avancePublicacion.set(null);
        this.procesando.set(false);
        this.publicaciones.reload();
        this.seleccion.set([]);
        if (publicados > 0)
          this.toasts.exito(
            publicados === 1
              ? '1 producto publicado en la tienda.'
              : `${publicados} productos publicados en la tienda.`,
          );
        if (fallas.length)
          this.errorAccion.set(
            `${fallas.length === 1 ? 'Un producto no se publicó' : `${fallas.length} productos no se publicaron`}. ${fallas.join(' ')}`,
          );
      });
  }

  private ejecutarPublicacion(cantidad: number): void {
    this.errorAccion.set(null);
    this.procesando.set(cantidad > 0);
  }

  protected desactivarSeleccion(): void {
    const ids = this.idsSeleccionados();
    this.dialogo
      .confirmar({
        titulo: 'Desactivar productos',
        mensaje:
          ids.length === 1
            ? 'El producto seleccionado dejará de venderse y publicarse. Los productos ya inactivos no cambian.'
            : `Los ${ids.length} productos seleccionados dejarán de venderse y publicarse. Los productos ya inactivos no cambian.`,
        accion: 'Desactivar productos',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.ejecutarMasiva(this.api.desactivar(ids))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ actualizados }) =>
          this.terminarMasiva(
            actualizados === 0
              ? 'Los productos seleccionados ya estaban inactivos.'
              : actualizados === 1
                ? '1 producto desactivado.'
                : `${actualizados} productos desactivados.`,
          ),
        error: (error: unknown) => this.fallarMasiva(error),
      });
  }

  /**
   * Total de una pestaña. Queda sin cifra mientras carga o si la consulta falla: leer el valor de un recurso con error
   * lanza, y la pantalla dejaría de mostrar el aviso de carga fallida.
   */
  private cuenta(conteo: HttpResourceRef<Paginado<ProductoFilaDto> | undefined>): number | null {
    return conteo.hasValue() ? conteo.value().total : null;
  }

  private consultaDeConteo(vista: Vista): PageQuery {
    const consulta = this.query();
    return {
      ...consulta,
      pagina: 1,
      tamanio: 1,
      filtros: { ...consulta.filtros, ...FILTROS_VISTA[vista] },
    };
  }

  private idsSeleccionados(): number[] {
    return this.seleccion().map(Number);
  }

  private ejecutarMasiva(accion: Observable<AccionMasivaDto>): Observable<AccionMasivaDto> {
    this.errorAccion.set(null);
    this.procesando.set(true);
    return accion;
  }

  private terminarMasiva(mensaje: string): void {
    this.procesando.set(false);
    this.toasts.exito(mensaje);
    this.recargar();
  }

  private fallarMasiva(error: unknown): void {
    this.procesando.set(false);
    this.errorAccion.set(textoDeError(codigoDe(error)));
  }

  private recargar(): void {
    this.seleccion.set([]);
    this.lista.reload();
    this.conteoTodos.reload();
    this.conteoActivos.reload();
    this.conteoInactivos.reload();
  }

  private eliminar(producto: ProductoFilaDto): void {
    this.errorAccion.set(null);
    this.dialogo
      .confirmar({
        titulo: 'Eliminar producto',
        mensaje:
          `El producto «${producto.nombre}» se eliminará con sus variantes, precios, costos y stock. ` +
          'Si tiene ventas, compras o movimientos de stock, quedará desactivado.',
        accion: 'Eliminar producto',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.eliminar(producto.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ baja }) => {
          this.toasts.exito(baja === 'fisica' ? 'Producto eliminado.' : 'Producto desactivado.');
          this.recargar();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
