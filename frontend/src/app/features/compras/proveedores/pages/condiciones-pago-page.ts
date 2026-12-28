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
import { Router } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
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
  OrdenTabla,
  Paginador,
  Pestanas,
  Sello,
  Tabla,
  ToastService,
} from '@shared/ui';
import {
  RUTA_SECCION_PROVEEDORES,
  SECCIONES_PROVEEDORES,
  SeccionProveedores,
} from '../proveedores.secciones';
import { abrirEditarCondicion } from '../components/editar-condicion';
import { CondicionesPagoApi } from '../data-access/condiciones-pago.api';
import {
  CondicionPagoAltaDto,
  CondicionPagoEdicionDto,
  CondicionPagoFilaDto,
} from '../data-access/models/condicion-pago.dto';
import { textoDeDias, textoDeVencimientos } from '@shared/data-access/vencimientos';

const ESPERA_BUSQUEDA_MS = 300;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Listado de condiciones de pago, pestaña de la pantalla de proveedores (patrón Listado, mockups 08 a 10): alta y edición en un drawer, sin baja; una condición
 * se desactiva desde el formulario (decisiones de implementación, CONDICION_PAGO). La búsqueda, la inclusión de
 * inactivas, el orden y la página viven en la URL.
 */
@Component({
  selector: 'app-condiciones-pago-page',
  imports: [
    Cabecera,
    Tabla,
    CeldaTabla,
    AccionesFila,
    Paginador,
    MenuAcciones,
    Pestanas,
    EstadoVacio,
    Boton,
    Icono,
    InputCampo,
    Sello,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './condiciones-pago-page.html',
  styleUrl: './condiciones-pago-page.scss',
})
export default class CondicionesPagoPage {
  private readonly api = inject(CondicionesPagoApi);
  private readonly dialogo = inject(DialogoService);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  /** Las pestañas se muestran a quien también administra los proveedores. */
  protected readonly conPestanas = this.auth.puede('proveedores:gestionar');
  protected readonly secciones = SECCIONES_PROVEEDORES;

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION_PROVEEDORES[seccion as SeccionProveedores]]);
  }
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly query = pageQueryDesdeUrl({ orden: 'nombre' });
  protected readonly lista = httpResource<Paginado<CondicionPagoFilaDto>>(() =>
    this.api.listarUrl(this.query()),
  );

  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly total = computed(() => (this.lista.hasValue() ? this.lista.value().total : 0));
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );

  protected readonly incluirInactivas = computed(
    () => this.query().filtros?.['incluirInactivos'] === 'true',
  );
  protected readonly filtrado = computed(() => !!this.query().q);

  protected readonly texto = signal(this.query().q ?? '');
  private temporizador?: ReturnType<typeof setTimeout>;

  protected readonly textoDeDias = textoDeDias;
  protected readonly textoDeVencimientos = textoDeVencimientos;

  protected readonly columnas: ColumnaTabla<CondicionPagoFilaDto>[] = [
    {
      clave: 'nombre',
      encabezado: 'Nombre',
      ordenable: true,
      principal: true,
      valor: (c) => c.nombre,
    },
    {
      clave: 'cantidadCuotas',
      encabezado: 'Cuotas',
      alinear: 'fin',
      ordenable: true,
      ancho: '100px',
    },
    {
      clave: 'diasPrimeraCuota',
      encabezado: 'Primera cuota',
      alinear: 'fin',
      ancho: '140px',
      valor: (c) => textoDeDias(c.diasPrimeraCuota),
    },
    {
      clave: 'diasEntreCuotas',
      encabezado: 'Entre cuotas',
      alinear: 'fin',
      ancho: '140px',
      valor: (c) => (c.cantidadCuotas === 1 ? '—' : textoDeDias(c.diasEntreCuotas)),
    },
    { clave: 'vencimientos', encabezado: 'Vencimientos', valor: (c) => textoDeVencimientos(c) },
    { clave: 'estado', encabezado: 'Estado', ancho: '120px' },
  ];
  protected readonly claveFila = (c: CondicionPagoFilaDto) => c.id;
  protected readonly orden = computed<OrdenTabla>(() => ({
    clave: this.query().orden ?? 'nombre',
    direccion: this.query().direccion ?? 'asc',
  }));

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const total = this.total();
    const cantidad = total === 1 ? '1 condición' : `${total.toLocaleString('es-AR')} condiciones`;
    if (this.filtrado())
      return total === 1
        ? '1 condición coincide con la búsqueda.'
        : `${cantidad} coinciden con la búsqueda.`;
    if (this.incluirInactivas()) return `${cantidad} en total, incluidas las inactivas.`;
    if (total === 0) return 'El sistema no tiene condiciones de pago activas.';
    return total === 1
      ? '1 condición activa para órdenes y facturas de proveedor.'
      : `${cantidad} activas para órdenes y facturas de proveedor.`;
  });

  protected readonly acciones = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((c) => [
          c.id,
          [
            { etiqueta: 'Ver', alHacer: () => this.editar(c, true) },
            { etiqueta: 'Editar', alHacer: () => this.editar(c) },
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

  protected alternarInactivas(evento: Event): void {
    const incluir = (evento.target as HTMLInputElement).checked ? 'true' : '';
    this.query.actualizar({ filtros: { ...this.query().filtros, incluirInactivos: incluir } });
  }

  protected quitarBusqueda(): void {
    clearTimeout(this.temporizador);
    this.texto.set('');
    this.query.actualizar({ q: '' });
  }

  protected ordenar(orden: OrdenTabla | null): void {
    if (orden) this.query.actualizar({ orden: orden.clave, direccion: orden.direccion });
  }

  protected nueva(): void {
    this.abrir(
      null,
      (dto) => this.api.crear(dto as CondicionPagoAltaDto),
      'Condición de pago creada.',
    );
  }

  /** Con `lectura`, abre el drawer en solo lectura («Ver»); desde ahí, «Editar» pasa a la edición. */
  private editar(condicion: CondicionPagoFilaDto, lectura = false): void {
    this.abrir(
      condicion,
      (dto) => this.api.actualizar(condicion.id, dto as CondicionPagoEdicionDto),
      'Cambios guardados.',
      lectura,
    );
  }

  /** El drawer guarda con la API de la página y se cierra solo si la operación se completó. */
  private abrir(
    condicion: CondicionPagoFilaDto | null,
    guardar: Parameters<typeof abrirEditarCondicion>[1]['guardar'],
    aviso: string,
    lectura = false,
  ): void {
    const puedeEditar = this.auth.puede('compras:gestionar');
    abrirEditarCondicion(this.dialogo, { condicion, guardar, lectura, puedeEditar })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toasts.exito(aviso);
        this.lista.reload();
      });
  }
}
