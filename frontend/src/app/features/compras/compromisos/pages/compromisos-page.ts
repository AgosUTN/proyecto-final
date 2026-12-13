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
import { estadosDeCompromiso } from '@core/estados/estados';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad } from '@core/formatters/texto';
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
  InputCampo,
  MenuAcciones,
  OrdenTabla,
  Paginador,
  Pestanas,
  Sello,
  Tabla,
} from '@shared/ui';
import { RUTA_SECCION, SECCIONES_COMPROMISOS, SeccionCompromisos } from '../compromisos.secciones';
import { SITUACIONES } from '../data-access/compromiso';
import { CompromisosApi } from '../data-access/compromisos.api';
import { CompromisoFilaDto, ProveedorOpcionDto } from '../data-access/models/compromiso.dto';
import { AccionesCompromiso } from './acciones-compromiso';

const ESPERA_BUSQUEDA_MS = 300;

/** Filtros propios del listado que se borran con «Quitar filtros». `facturaId` llega desde un enlace. */
const FILTROS = ['estado', 'proveedorId', 'desde', 'hasta', 'facturaId'] as const;
type Filtro = (typeof FILTROS)[number];

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Títulos a pagar a los proveedores (patrón Listado, mockup 02), del vencimiento más próximo al más lejano. La
 * búsqueda, los filtros, el orden y la página viven en la URL.
 */
@Component({
  selector: 'app-compromisos-page',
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
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './compromisos-page.html',
  styleUrl: './compromisos-page.scss',
})
export default class CompromisosPage {
  private readonly api = inject(CompromisosApi);
  private readonly acciones = inject(AccionesCompromiso);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_COMPROMISOS;
  protected readonly situaciones = SITUACIONES;
  protected readonly estadosDe = estadosDeCompromiso;

  protected readonly query = pageQueryDesdeUrl({ orden: 'vencimiento', direccion: 'asc' });
  protected readonly rangoInvalido = computed(() => rangoInvalido(this.query()));

  protected readonly lista = httpResource<Paginado<CompromisoFilaDto>>(() =>
    this.rangoInvalido() ? undefined : this.api.listarUrl(this.query()),
  );
  protected readonly filas = computed<CompromisoFilaDto[]>(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() =>
    this.lista.hasValue() && !this.rangoInvalido() ? this.lista.value().total : 0,
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);

  private readonly proveedores = httpResource<Paginado<ProveedorOpcionDto>>(() =>
    this.api.proveedoresUrl(),
  );
  protected readonly opcionesProveedor = computed(() =>
    this.proveedores.hasValue() ? this.proveedores.value().datos : [],
  );

  protected filtro(clave: Filtro): string {
    return this.query().filtros?.[clave] ?? '';
  }
  protected readonly filtrado = computed(
    () => !!this.query().q || FILTROS.some((clave) => !!this.query().filtros?.[clave]),
  );

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly columnas: ColumnaTabla<CompromisoFilaDto>[] = [
    { clave: 'titulo', encabezado: 'Compromiso', principal: true },
    { clave: 'proveedor', encabezado: 'Proveedor', ordenable: true, valor: (c) => c.proveedor },
    { clave: 'vencimiento', encabezado: 'Vencimiento', ordenable: true },
    { clave: 'estado', encabezado: 'Estado' },
    { clave: 'monto', encabezado: 'Monto', alinear: 'fin', ordenable: true },
    { clave: 'interes', encabezado: 'Interés a hoy', alinear: 'fin', secundaria: true },
    { clave: 'pendiente', encabezado: 'Pendiente', alinear: 'fin' },
  ];
  protected readonly claveFila = (c: CompromisoFilaDto) => c.id;
  protected readonly descripcionFila = (c: CompromisoFilaDto) => `el compromiso ${c.identificador}`;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'vencimiento',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue() || this.rangoInvalido()) return null;
    const total = this.total();
    if (this.filtrado()) {
      return `${cantidad(total, 'compromiso coincide', 'compromisos coinciden')} con los filtros.`;
    }
    if (total === 0) return 'El sistema todavía no registra compromisos de pago.';
    return `${cantidad(total, 'título a pagar', 'títulos a pagar')} a proveedores, uno por cuota de cada factura imputada.`;
  });

  protected readonly menu = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((c) => {
          const items: AccionMenu[] = [
            {
              etiqueta: 'Ver',
              alHacer: () => void this.router.navigate(['/compras/compromisos', c.id, 'ver']),
            },
          ];
          if (c.estado === 'PENDIENTE') {
            items.push(
              { etiqueta: 'Registrar pago', alHacer: () => this.pagar(c) },
              { etiqueta: 'Abrir reclamo', alHacer: () => this.reclamar(c) },
            );
          } else if (c.estado === 'EN_RECLAMO') {
            items.push({ etiqueta: 'Resolver reclamo', alHacer: () => this.resolver(c) });
          }
          return [c.id, items];
        }),
      ),
  );

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionCompromisos]]);
  }

  private pagar(c: CompromisoFilaDto): void {
    this.ejecutar(this.acciones.pagar(c.id));
  }
  private reclamar(c: CompromisoFilaDto): void {
    this.ejecutar(this.acciones.reclamar(c));
  }
  private resolver(c: CompromisoFilaDto): void {
    this.ejecutar(this.acciones.resolver(c.id));
  }
  private ejecutar(accion: ReturnType<AccionesCompromiso['pagar']>): void {
    this.errorAccion.set(null);
    accion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.lista.reload(),
      error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
    });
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
