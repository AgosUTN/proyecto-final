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
  Pestanas,
  Skeleton,
  ToastService,
} from '@shared/ui';
import { PoliticaDevolucionDetalleDto } from '../data-access/models/politica-devolucion.dto';
import { PoliticaDevolucionApi } from '../data-access/politica-devolucion.api';
import { RUTA_SECCION, SECCIONES_PARAMETROS, SeccionParametros } from '../parametros.secciones';

/** Plazo de devolución sin motivo: de 0 a 365 días, igual que en el backend. */
const DIAS_MAXIMOS = 365;
/** Plazo de arrepentimiento mínimo de una venta a distancia (Ley 24.240, artículo 34). */
const DIAS_MINIMOS_A_DISTANCIA = 10;

const plazoDesde = (minimo: number) => [
  Validators.required,
  Validators.min(minimo),
  Validators.max(DIAS_MAXIMOS),
  Validators.pattern(/^\d+$/),
];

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
  protected readonly diasMinimosADistancia = DIAS_MINIMOS_A_DISTANCIA;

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
    diasHastaSinMotivo: [0, plazoDesde(0)],
    diasHastaSinMotivoDistancia: [DIAS_MINIMOS_A_DISTANCIA, plazoDesde(DIAS_MINIMOS_A_DISTANCIA)],
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly bajada =
    'Valores que el sistema usa en las ventas, los comprobantes y las devoluciones.';

  constructor() {
    effect(() => {
      const politica = this.politica();
      if (!politica) return;
      const { diasHastaSinMotivo, diasHastaSinMotivoDistancia } = politica;
      untracked(() => this.form.reset({ diasHastaSinMotivo, diasHastaSinMotivoDistancia }));
    });
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionParametros]]);
  }

  protected errorDias(campo: 'diasHastaSinMotivo' | 'diasHastaSinMotivoDistancia'): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['pattern']) return 'Ingresar una cantidad entera de días.';
    return textoDeValidacion(control.errors);
  }

  protected aviso(): string | null {
    if (!this.enviado() || this.form.valid) return null;
    const campos = Object.values(this.form.controls).filter((control) => control.invalid).length;
    return campos === 1
      ? '1 campo requiere corrección en Plazo de devolución.'
      : `${campos} campos requieren corrección en Plazo de devolución.`;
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
