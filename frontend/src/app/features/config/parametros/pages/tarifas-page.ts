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
import { switchMap } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { NOMBRE_PROVINCIA } from '@core/estados/nombres';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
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
import { abrirEditarEnvioGratis } from '../components/editar-envio-gratis';
import { abrirEditarTarifa } from '../components/editar-tarifa';
import { ConfiguracionEnvioDto, TarifaEnvioFilaDto } from '../data-access/models/tarifa-envio.dto';
import { TarifasEnvioApi } from '../data-access/tarifas-envio.api';
import { RUTA_SECCION, SECCIONES_PARAMETROS, SeccionParametros } from '../parametros.secciones';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

const formatoMonto = new ArsPipe();

/**
 * Pestaña «Tarifas de envío» de Parámetros (patrón Listado; decisiones de implementación, TARIFA_ENVIO). Catálogo fijo:
 * una tarifa por provincia, que se edita en un drawer y no tiene alta ni baja. Incluye el monto mínimo para el envío
 * gratuito (RNS-VENTA-15).
 */
@Component({
  selector: 'app-tarifas-page',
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
    ArsPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tarifas-page.html',
  styleUrl: './parametros-page.scss',
})
export default class TarifasPage {
  private readonly api = inject(TarifasEnvioApi);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  private readonly dialogo = inject(DialogoService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_PARAMETROS;

  protected readonly lista = httpResource<Paginado<TarifaEnvioFilaDto>>(() => this.api.listarUrl());
  protected readonly config = httpResource<Respuesta<ConfiguracionEnvioDto>>(
    () => this.api.configuracionUrl,
  );
  protected readonly filas = computed(() =>
    this.lista.hasValue() ? this.lista.value().datos : [],
  );
  protected readonly envioGratis = computed(() =>
    this.config.hasValue() ? this.config.value().datos.montoMinimoEnvioGratis : null,
  );
  protected readonly errorCarga = computed(() =>
    this.lista.error() ? textoDeError(codigoDe(this.lista.error())) : null,
  );
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly columnas: ColumnaTabla<TarifaEnvioFilaDto>[] = [
    { clave: 'provincia', encabezado: 'Provincia', principal: true },
    { clave: 'importe', encabezado: 'Importe del envío', alinear: 'fin', ancho: '180px' },
    { clave: 'diasEntrega', encabezado: 'Días de entrega', alinear: 'fin', ancho: '160px' },
  ];
  protected readonly claveFila = (t: TarifaEnvioFilaDto) => t.id;

  protected readonly bajada = computed(() => {
    if (!this.lista.hasValue()) return null;
    const filas = this.filas();
    const sinImporte = filas.filter((t) => t.importe === null).length;
    const importes =
      sinImporte === 0
        ? 'todas con importe definido'
        : sinImporte === 1
          ? '1 sin importe, que se informa en cada venta'
          : `${sinImporte} sin importe, que se informa en cada venta`;
    const minimo = this.envioGratis();
    const gratis =
      minimo === null
        ? 'Sin envío gratuito configurado.'
        : `Envío gratuito desde ${formatoMonto.transform(minimo)}.`;
    return `${filas.length} provincias, ${importes}. ${gratis}`;
  });

  protected readonly acciones = computed(
    () =>
      new Map<number, AccionMenu[]>(
        this.filas().map((t) => [
          t.id,
          [
            { etiqueta: 'Ver', alHacer: () => this.editar(t, true) },
            { etiqueta: 'Editar', alHacer: () => this.editar(t) },
          ],
        ]),
      ),
  );

  protected nombreDe(fila: TarifaEnvioFilaDto): string {
    return NOMBRE_PROVINCIA[fila.provincia];
  }

  protected textoDias(dias: number): string {
    return dias === 1 ? '1 día' : `${dias} días`;
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionParametros]]);
  }

  protected editarEnvioGratis(): void {
    this.errorAccion.set(null);
    abrirEditarEnvioGratis(this.dialogo, this.envioGratis())
      .pipe(
        switchMap((dto) => this.api.actualizarConfiguracion(dto)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Envío gratuito actualizado.');
          this.config.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }

  /** Con `lectura`, abre el drawer en solo lectura («Ver»); desde ahí, «Editar» pasa a la edición. */
  private editar(tarifa: TarifaEnvioFilaDto, lectura = false): void {
    this.errorAccion.set(null);
    abrirEditarTarifa(this.dialogo, tarifa, {
      lectura,
      puedeEditar: this.auth.puede('parametros:editar'),
    })
      .pipe(
        switchMap((dto) => this.api.actualizar(tarifa.id, dto)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toasts.exito('Tarifa de envío actualizada.');
          this.lista.reload();
        },
        error: (error: unknown) => this.errorAccion.set(textoDeError(codigoDe(error))),
      });
  }
}
