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
import { AuthStore } from '@core/auth/auth.store';
import { Router } from '@angular/router';
import { switchMap } from 'rxjs';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado } from '@shared/data-access/api.types';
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
  MenuAcciones,
  Pestanas,
  Tabla,
  ToastService,
} from '@shared/ui';
import { abrirEditarMedio } from '../components/editar-medio';
import { MediosPagoApi } from '../data-access/medios-pago.api';
import { MedioPagoFilaDto } from '../data-access/models/medio-pago.dto';
import { NOMBRE_MEDIO } from '../data-access/nombres';
import { RUTA_SECCION, SECCIONES_PARAMETROS, SeccionParametros } from '../parametros.secciones';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Pestaña «Medios de pago» de Parámetros (patrón Listado). Catálogo fijo (RNS-MPG-01): cada medio se edita en un drawer y no
 * tiene alta ni baja.
 */
@Component({
  selector: 'app-medios-page',
  imports: [
    Cabecera,
    Pestanas,
    Tabla,
    CeldaTabla,
    AccionesFila,
    MenuAcciones,
    EstadoVacio,
    Alerta,
    Boton,
    PorcentajePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './medios-page.html',
  styleUrl: './parametros-page.scss',
})
export default class MediosPage {
  private readonly api = inject(MediosPagoApi);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_PARAMETROS;

  protected readonly lista = httpResource<Paginado<MedioPagoFilaDto>>(() => this.api.listarUrl());
  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly columnas: ColumnaTabla<MedioPagoFilaDto>[] = [
    { clave: 'nombre', encabezado: 'Medio de pago', principal: true },
    { clave: 'comisionPorcentaje', encabezado: 'Comisión', alinear: 'fin', ancho: '140px' },
    {
      clave: 'requiereProcesamiento',
      encabezado: 'Requiere procesamiento',
      ancho: '200px',
      valor: (m) => (m.requiereProcesamiento ? 'Sí' : 'No'),
    },
  ];
  protected readonly claveFila = (m: MedioPagoFilaDto) => m.id;

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const filas = this.filas();
    const procesados = filas.filter((m) => m.requiereProcesamiento).length;
    const detalle =
      procesados === 0
        ? 'ninguno requiere procesamiento'
        : procesados === 1
          ? '1 requiere procesamiento'
          : `${procesados} requieren procesamiento`;
    return `${filas.length} medios de pago: ${detalle}.`;
  });

  protected readonly acciones = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((m) => [
          m.id,
          [
            { etiqueta: 'Ver', alHacer: () => this.editar(m, true) },
            { etiqueta: 'Editar', alHacer: () => this.editar(m) },
          ],
        ]),
      ),
  );

  /** Nombre legible de la fila, para las celdas y las etiquetas accesibles. */
  protected nombreDe(fila: MedioPagoFilaDto): string {
    return NOMBRE_MEDIO[fila.nombre];
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionParametros]]);
  }

  /** Con `lectura`, abre el drawer en solo lectura («Ver»); desde ahí, «Editar» pasa a la edición. */
  private editar(medio: MedioPagoFilaDto, lectura = false): void {
    this.errorAccion.set(null);
    abrirEditarMedio(this.dialogo, medio, {
      lectura,
      puedeEditar: this.auth.puede('parametros:editar'),
    })
      .pipe(
        switchMap((dto) => this.api.actualizar(medio.id, dto)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Medio de pago actualizado.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
