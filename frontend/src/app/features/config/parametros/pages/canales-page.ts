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
import { abrirEditarCanal } from '../components/editar-canal';
import { CanalesVentaApi } from '../data-access/canales-venta.api';
import { CanalVentaFilaDto } from '../data-access/models/canal-venta.dto';
import { NOMBRE_CANAL } from '../data-access/nombres';
import { RUTA_SECCION, SECCIONES_PARAMETROS, SeccionParametros } from '../parametros.secciones';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Pestaña «Canales de venta» de Parámetros (patrón Listado). Catálogo fijo: cada canal se edita en un drawer y no
 * tiene alta ni baja.
 */
@Component({
  selector: 'app-canales-page',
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
  templateUrl: './canales-page.html',
  styleUrl: './parametros-page.scss',
})
export default class CanalesPage {
  private readonly api = inject(CanalesVentaApi);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_PARAMETROS;

  protected readonly lista = httpResource<Paginado<CanalVentaFilaDto>>(() => this.api.listarUrl());
  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly columnas: ColumnaTabla<CanalVentaFilaDto>[] = [
    { clave: 'nombre', encabezado: 'Canal', principal: true },
    { clave: 'comisionPorcentaje', encabezado: 'Comisión', alinear: 'fin', ancho: '140px' },
    {
      clave: 'esAutomatizado',
      encabezado: 'Automatizado',
      ancho: '160px',
      valor: (c) => (c.esAutomatizado ? 'Sí' : 'No'),
    },
    {
      clave: 'requiereEnvio',
      encabezado: 'Requiere envío',
      ancho: '160px',
      valor: (c) => (c.requiereEnvio ? 'Sí' : 'No'),
    },
  ];
  protected readonly claveFila = (c: CanalVentaFilaDto) => c.id;

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const filas = this.filas();
    const conComision = filas.filter((c) => c.comisionPorcentaje > 0).length;
    const conEnvio = filas.filter((c) => c.requiereEnvio).length;
    const comision =
      conComision === 0
        ? 'ninguno con comisión'
        : conComision === 1
          ? '1 con comisión'
          : `${conComision} con comisión`;
    const envio =
      conEnvio === 0
        ? 'ninguno con envío'
        : conEnvio === 1
          ? '1 con envío'
          : `${conEnvio} con envío`;
    return `${filas.length} canales de venta: ${comision} y ${envio}.`;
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

  /** Nombre legible de la fila, para las celdas y las etiquetas accesibles. */
  protected nombreDe(fila: CanalVentaFilaDto): string {
    return NOMBRE_CANAL[fila.nombre];
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionParametros]]);
  }

  /** Con `lectura`, abre el drawer en solo lectura («Ver»); desde ahí, «Editar» pasa a la edición. */
  private editar(canal: CanalVentaFilaDto, lectura = false): void {
    this.errorAccion.set(null);
    abrirEditarCanal(this.dialogo, canal, {
      lectura,
      puedeEditar: this.auth.puede('parametros:editar'),
    })
      .pipe(
        switchMap((dto) => this.api.actualizar(canal.id, dto)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Canal de venta actualizado.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
