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
import { switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { ESTADO_PRODUCTO, Estado } from '@core/estados/estados';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad, nombreVariante } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
import { pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  AccionMenu,
  AccionesFila,
  Alerta,
  Boton,
  Cabecera,
  CeldaGrupo,
  CeldaTabla,
  ChipFiltro,
  ColumnaTabla,
  DialogoService,
  EstadoVacio,
  InputCampo,
  MenuAcciones,
  Paginador,
  Pestanas,
  Sello,
  Tabla,
  ToastService,
} from '@shared/ui';
import { abrirResolverIncidencia } from '../components/resolver-incidencia';
import { IncidenciaDto, ProveedorOpcionDto } from '../data-access/models/recepcion.dto';
import { textoDeIncidencia } from '../data-access/recepcion';
import { RecepcionesApi } from '../data-access/recepciones.api';
import { RUTA_SECCION, SECCIONES_RECEPCIONES, SeccionRecepciones } from '../recepciones.secciones';

const FALTANTE: Estado = { texto: 'Faltante', tono: 'adv' };

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Bandeja de incidencias de recepción (CUU4.4; patrón Listado, mockup 02, con las filas de grupo del 41): las líneas no
 * conformes y las faltantes sin resolver, agrupadas por recepción. «Resolver» abre un drawer con las resoluciones que
 * admite la línea. La orden que queda parcialmente recibida se cierra con faltante desde su ficha, que se abre desde acá.
 */
@Component({
  selector: 'app-incidencias-page',
  imports: [
    RouterLink,
    Cabecera,
    Pestanas,
    Tabla,
    CeldaTabla,
    CeldaGrupo,
    AccionesFila,
    MenuAcciones,
    Paginador,
    EstadoVacio,
    Alerta,
    Boton,
    ChipFiltro,
    InputCampo,
    Sello,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './incidencias-page.html',
  styleUrl: './listado-recepciones.scss',
})
export default class IncidenciasPage {
  private readonly api = inject(RecepcionesApi);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_RECEPCIONES;
  protected readonly nombreVariante = nombreVariante;
  protected readonly unidades = textoDeIncidencia;

  protected readonly query = pageQueryDesdeUrl({ orden: 'fecha', direccion: 'desc' });
  protected readonly proveedorId = computed(() => this.query().filtros?.['proveedorId'] ?? '');
  protected readonly recepcionId = computed(() => this.query().filtros?.['recepcionId'] ?? '');
  protected readonly filtrado = computed(() => !!this.proveedorId() || !!this.recepcionId());

  protected readonly lista = httpResource<Paginado<IncidenciaDto>>(() =>
    this.api.incidenciasUrl(this.query()),
  );
  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);
  /** Orden de la última incidencia resuelta que puede cerrarse con faltante si no espera más unidades. */
  protected readonly ordenCerrable = signal<{ id: number; numeroOrden: string } | null>(null);

  protected readonly veOrdenes = computed(() => this.auth.puede('compras:gestionar'));
  protected readonly filtraProveedor = computed(
    () =>
      this.auth.puede('proveedores:gestionar') ||
      this.auth.puede('productos:leer') ||
      this.auth.puede('recepciones:registrar'),
  );
  private readonly proveedores = httpResource<Paginado<ProveedorOpcionDto>>(() =>
    this.filtraProveedor() ? this.api.proveedoresUrl() : undefined,
  );
  protected readonly opcionesProveedor = computed(() =>
    this.proveedores.hasValue() ? this.proveedores.value().datos : [],
  );
  /** Recepción del filtro, para nombrarla en su chip: su número llega en cada una de sus incidencias. */
  protected readonly nombreRecepcion = computed(() => {
    const numero = this.filas().find((i) => String(i.recepcionId) === this.recepcionId());
    return numero ? `Remito ${numero.numeroRemito}` : 'Recepción seleccionada';
  });

  protected readonly columnas: ColumnaTabla<IncidenciaDto>[] = [
    { clave: 'variante', encabezado: 'Variante', principal: true },
    { clave: 'orden', encabezado: 'Orden' },
    { clave: 'incidencia', encabezado: 'Incidencia' },
    { clave: 'unidades', encabezado: 'Unidades', valor: (i) => textoDeIncidencia(i) },
    { clave: 'observacion', encabezado: 'Observación', valor: (i) => i.observacion ?? '—' },
  ];
  protected readonly claveFila = (i: IncidenciaDto) => i.lineaId;
  protected readonly grupoFila = (i: IncidenciaDto) => i.recepcionId;

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    if (this.filtrado()) {
      return total === 1
        ? '1 incidencia sin resolver coincide con los filtros.'
        : `${total.toLocaleString('es-AR')} incidencias sin resolver coinciden con los filtros.`;
    }
    return total === 0
      ? 'Ninguna recepción tiene incidencias para resolver.'
      : `${cantidad(total, 'incidencia', 'incidencias')} para resolver, entre unidades no conformes y faltantes según el remito.`;
  });

  protected readonly menu = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((i) => {
          const items: AccionMenu[] = [
            { etiqueta: 'Resolver', alHacer: () => this.resolver(i) },
            {
              etiqueta: 'Ver recepción',
              alHacer: () =>
                void this.router.navigate(['/inventario/recepciones', i.recepcionId, 'ver']),
            },
          ];
          const orden = i.orden;
          if (orden && this.veOrdenes()) {
            items.push({
              etiqueta: 'Ver orden de compra',
              alHacer: () => void this.router.navigate(['/compras/ordenes', orden.id, 'ver']),
            });
          }
          return [i.lineaId, items];
        }),
      ),
  );

  /** Estado de la línea; una conforme está en la bandeja por su faltante. */
  protected estadoDe(incidencia: IncidenciaDto): Estado {
    return incidencia.estadoProducto === 'CONFORME'
      ? FALTANTE
      : ESTADO_PRODUCTO[incidencia.estadoProducto];
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionRecepciones]]);
  }

  protected filtrarProveedor(valor: string): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, proveedorId: valor } });
  }

  protected quitarRecepcion(): void {
    this.query.actualizar({ filtros: { ...this.query().filtros, recepcionId: '' } });
  }

  protected quitarFiltros(): void {
    this.query.actualizar({ filtros: {} });
  }

  protected resolver(incidencia: IncidenciaDto): void {
    this.errorAccion.set(null);
    this.ordenCerrable.set(null);
    abrirResolverIncidencia(this.dialogo, incidencia)
      .pipe(
        switchMap((dto) => this.api.resolver(incidencia.lineaId, dto)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (recepcion) => {
          this.toasts.exito('Incidencia resuelta.');
          const linea = recepcion.lineas.find((l) => l.id === incidencia.lineaId);
          // Al esperar la reposición, la orden tiene que seguir abierta para admitir el otro remito
          const orden =
            linea?.resolucion === 'ESPERAR_REPOSICION'
              ? undefined
              : recepcion.ordenes.find((o) => o.id === incidencia.orden?.id && o.cerrable);
          this.ordenCerrable.set(orden && this.veOrdenes() ? orden : null);
          this.lista.reload();
        },
        error: (error: unknown) => {
          this.errorAccion.set(textoDeError(codigoDe(error)));
          // Otra persona pudo resolverla mientras tanto
          this.lista.reload();
        },
      });
  }
}
