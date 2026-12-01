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
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { applyServerErrors } from '@shared/forms/server-errors';
import {
  Alerta,
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  EstadoVacio,
  InputCampo,
  Panel,
  Pestanas,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { PoliticaDevolucionDetalleDto } from '../data-access/models/politica-devolucion.dto';
import { PoliticaDevolucionApi } from '../data-access/politica-devolucion.api';
import { RUTA_SECCION, SECCIONES_PARAMETROS, SeccionParametros } from '../parametros.secciones';

/** Plazo de devolución sin motivo: de 0 a 365 días, igual que en el backend. */
const DIAS_MAXIMOS = 365;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Pestaña «Política de devolución» de Parámetros (patrón Formulario). Registro único: se edita, no se crea ni se
 * elimina.
 */
@Component({
  selector: 'app-politica-page',
  imports: [
    ReactiveFormsModule,
    Cabecera,
    Pestanas,
    Panel,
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
  templateUrl: './politica-page.html',
  styleUrl: './parametros-page.scss',
})
export default class PoliticaPage {
  private readonly api = inject(PoliticaDevolucionApi);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_PARAMETROS;
  protected readonly diasMaximos = DIAS_MAXIMOS;

  protected readonly detalle = httpResource<Respuesta<PoliticaDevolucionDetalleDto>>(
    () => this.api.obtenerUrl,
  );
  protected readonly politica = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  protected readonly form = this.fb.group({
    diasHastaSinMotivo: [
      0,
      [
        Validators.required,
        Validators.min(0),
        Validators.max(DIAS_MAXIMOS),
        Validators.pattern(/^\d+$/),
      ],
    ],
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly bajada = computed(() => {
    const politica = this.politica();
    if (!politica) return null;
    const dias = politica.diasHastaSinMotivo;
    if (dias === 0) return 'Las devoluciones se aceptan solo con un motivo que las justifique.';
    const plazo = dias === 1 ? '1 día' : `${dias} días`;
    return `Las devoluciones sin motivo se aceptan dentro de ${plazo}. Pasado ese plazo, requieren un motivo.`;
  });

  constructor() {
    effect(() => {
      const politica = this.politica();
      if (politica)
        untracked(() => this.form.reset({ diasHastaSinMotivo: politica.diasHastaSinMotivo }));
    });
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionParametros]]);
  }

  protected errorDias(): string | null {
    const control = this.form.controls.diasHastaSinMotivo;
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['pattern']) return 'Ingresar una cantidad entera de días.';
    return textoDeValidacion(control.errors);
  }

  protected aviso(): string | null {
    return this.enviado() && this.form.invalid
      ? 'Revisar los campos marcados en Plazo de devolución.'
      : null;
  }

  protected guardar(): void {
    this.enviado.set(true);
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.errorAccion.set(null);
    this.api
      .actualizar(this.form.getRawValue())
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
