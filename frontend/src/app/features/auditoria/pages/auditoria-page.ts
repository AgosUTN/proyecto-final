import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { AuthStore } from '@core/auth/auth.store';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
import { PageQuery, pageQueryDesdeUrl } from '@shared/data-access/page-query';
import {
  Alerta,
  Boton,
  Cabecera,
  CeldaTabla,
  ColumnaTabla,
  EstadoVacio,
  InputCampo,
  OrdenTabla,
  Paginador,
  Tabla,
} from '@shared/ui';
import { AuditoriaApi } from '../data-access/auditoria.api';
import { CambioAuditado, TEXTOS_ACCION, TEXTOS_ENTIDAD, leerMotivo } from '../data-access/motivo';
import {
  AccionAuditoria,
  EntidadAuditada,
  ObjetoAuditoriaFilaDto,
} from '../data-access/models/objeto-auditoria-fila.dto';
import { UsuarioOpcionDto } from '../data-access/models/usuario-opcion.dto';

const ESPERA_BUSQUEDA_MS = 300;

/** Diferencia horaria de Argentina, sin horario de verano: el día del filtro se interpreta en esa zona. */
const ZONA_ARGENTINA = '-03:00';

/** Filtros propios del listado que se borran con «Quitar filtros». */
const FILTROS = ['entidad', 'accion', 'usuarioId', 'idEntidad', 'desde', 'hasta'] as const;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/** Día siguiente a una fecha `AAAA-MM-DD`, en el mismo formato. */
function diaSiguiente(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + 1)).toISOString().slice(0, 10);
}

interface FilaVista extends ObjetoAuditoriaFilaDto {
  textoEntidad: string;
  cambio: CambioAuditado | null;
}

/**
 * Auditoría (patrón Listado, mockup 02): un registro por campo dado de alta, modificado o eliminado en las entidades
 * auditadas. Los filtros, la búsqueda, el orden y la página viven en la URL; las fechas, como días `AAAA-MM-DD`.
 */
@Component({
  selector: 'app-auditoria-page',
  imports: [
    Cabecera,
    Tabla,
    CeldaTabla,
    Paginador,
    EstadoVacio,
    Alerta,
    Boton,
    InputCampo,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auditoria-page.html',
  styleUrl: './auditoria-page.scss',
})
export default class AuditoriaPage {
  private readonly api = inject(AuditoriaApi);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly query = pageQueryDesdeUrl({ orden: 'fechaHora', direccion: 'desc' });

  protected readonly desde = computed(() => this.query().filtros?.['desde'] ?? '');
  protected readonly hasta = computed(() => this.query().filtros?.['hasta'] ?? '');
  protected readonly rangoInvalido = computed(
    () => !!this.desde() && !!this.hasta() && this.desde() > this.hasta(),
  );

  /** Consulta para la API: los días de la URL pasan a instantes con la zona de Argentina; `hasta` es exclusivo. */
  private readonly consultaApi = computed<PageQuery | undefined>(() => {
    if (this.rangoInvalido()) return undefined;
    const consulta = this.query();
    const filtros = { ...consulta.filtros };
    if (filtros['desde']) filtros['desde'] = `${filtros['desde']}T00:00:00${ZONA_ARGENTINA}`;
    if (filtros['hasta'])
      filtros['hasta'] = `${diaSiguiente(filtros['hasta'])}T00:00:00${ZONA_ARGENTINA}`;
    return { ...consulta, filtros };
  });

  protected readonly lista = httpResource<Paginado<ObjetoAuditoriaFilaDto>>(() => {
    const consulta = this.consultaApi();
    return consulta ? this.api.listarUrl(consulta) : undefined;
  });

  /** Los usuarios del filtro por autor solo se consultan con permiso para administrar usuarios. */
  protected readonly filtraPorUsuario = computed(() => this.auth.puede('usuarios:administrar'));
  protected readonly usuarios = httpResource<Paginado<UsuarioOpcionDto>>(() =>
    this.filtraPorUsuario() ? this.api.usuariosUrl() : undefined,
  );
  protected readonly opcionesUsuario = computed(() =>
    this.usuarios.hasValue() ? this.usuarios.value().datos : [],
  );

  protected readonly opcionesEntidad = Object.entries(TEXTOS_ENTIDAD) as [
    EntidadAuditada,
    string,
  ][];
  protected readonly opcionesAccion = Object.entries(TEXTOS_ACCION) as [AccionAuditoria, string][];

  protected readonly filas = computed<FilaVista[]>(() =>
    this.lista.hasValue() && !this.rangoInvalido()
      ? this.lista.value().datos.map((fila) => ({
          ...fila,
          textoEntidad: TEXTOS_ENTIDAD[fila.entidad],
          cambio: leerMotivo(fila.accion, fila.motivoSistema),
        }))
      : [],
  );
  protected readonly total = computed(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().total : 0,
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  protected readonly entidad = computed(() => this.query().filtros?.['entidad'] ?? '');
  protected readonly accion = computed(() => this.query().filtros?.['accion'] ?? '');
  protected readonly usuarioId = computed(() => this.query().filtros?.['usuarioId'] ?? '');
  protected readonly filtrado = computed(
    () => !!this.query().q || FILTROS.some((clave) => !!this.query().filtros?.[clave]),
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<FilaVista>[] = [
    { clave: 'fechaHora', encabezado: 'Fecha y hora', ordenable: true },
    { clave: 'registro', encabezado: 'Registro', principal: true },
    { clave: 'accion', encabezado: 'Acción', valor: (f) => TEXTOS_ACCION[f.accion] },
    { clave: 'campo', encabezado: 'Campo' },
    { clave: 'anterior', encabezado: 'Valor anterior' },
    { clave: 'nuevo', encabezado: 'Valor nuevo' },
    { clave: 'usuario', encabezado: 'Usuario', valor: (f) => f.usuario },
  ];
  protected readonly claveFila = (f: FilaVista) => f.id;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'fechaHora',
    direccion: this.query().direccion ?? 'desc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue() || this.rangoInvalido()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 cambio' : `${total.toLocaleString('es-AR')} cambios`;
    if (this.filtrado()) {
      return total === 1
        ? '1 cambio coincide con los filtros.'
        : `${cantidad} coinciden con los filtros.`;
    }
    if (total === 0) return 'El sistema todavía no registra cambios auditados.';
    return `${cantidad} registrados en los datos maestros, cada uno con su autor y su fecha.`;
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

  protected filtrar(clave: (typeof FILTROS)[number], evento: Event): void {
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
