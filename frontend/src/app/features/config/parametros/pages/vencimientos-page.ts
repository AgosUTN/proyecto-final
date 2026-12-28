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
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { avisoDeErrores } from '@shared/forms/secciones';
import { applyServerErrors } from '@shared/forms/server-errors';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  EstadoVacio,
  InputCampo,
  Pestanas,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { VencimientosDetalleDto } from '../data-access/models/vencimientos.dto';
import { VencimientosApi } from '../data-access/vencimientos.api';
import { RUTA_SECCION, SECCIONES_PARAMETROS, SeccionParametros } from '../parametros.secciones';

const DIAS_MAXIMOS = 60;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Pestaña «Vencimientos» de Parámetros (patrón de la política de devolución, mockup 11): días de anticipación con los
 * que una cuota a pagar a un proveedor se informa por vencer (CUU6.2). Registro único.
 */
@Component({
  selector: 'app-parametros-vencimientos-page',
  imports: [
    ReactiveFormsModule,
    Cabecera,
    Pestanas,
    Campo,
    InputCampo,
    BarraAcciones,
    Boton,
    Alerta,
    EstadoVacio,
    Skeleton,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vencimientos-page.html',
  styleUrl: './parametros-page.scss',
})
export default class VencimientosPage {
  private readonly api = inject(VencimientosApi);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_PARAMETROS;
  protected readonly diasMaximos = DIAS_MAXIMOS;

  protected readonly detalle = httpResource<Respuesta<VencimientosDetalleDto>>(
    () => this.api.obtenerUrl,
  );
  protected readonly configuracion = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  protected readonly form = this.fb.group({
    diasAnticipacionVencimientos: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(DIAS_MAXIMOS),
      maxDecimales(0),
    ]),
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly bajada = computed(() => {
    const dias = this.configuracion()?.diasAnticipacionVencimientos;
    if (dias === undefined) return null;
    return dias === 0
      ? 'Las cuotas a proveedores se informan por vencer el mismo día de su vencimiento.'
      : `Las cuotas a proveedores se informan por vencer con ${cantidad(dias, 'día', 'días')} de anticipación.`;
  });

  constructor() {
    effect(() => {
      const configuracion = this.configuracion();
      if (!configuracion) return;
      const { diasAnticipacionVencimientos } = configuracion;
      untracked(() => this.form.reset({ diasAnticipacionVencimientos }));
    });
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionParametros]]);
  }

  protected error(): string | null {
    const control = this.form.controls.diasAnticipacionVencimientos;
    return control.touched || this.enviado() ? textoDeValidacion(control.errors) : null;
  }

  protected aviso(): string | null {
    if (!this.enviado()) return null;
    return avisoDeErrores([
      { etiqueta: 'Aviso de vencimientos', errores: this.form.invalid ? 1 : 0 },
    ]);
  }

  protected guardar(): void {
    this.enviado.set(true);
    const dias = this.form.controls.diasAnticipacionVencimientos.value;
    if (this.form.invalid || dias === null || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }
    this.guardando.set(true);
    this.errorAccion.set(null);
    this.api
      .actualizar({ diasAnticipacionVencimientos: dias })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.enviado.set(false);
          this.toasts.exito('Cambios guardados.');
          this.detalle.reload();
        },
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.form, error))
            this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }
}
