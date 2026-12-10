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
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { avisoDeErrores, erroresDeSeccion } from '@shared/forms/secciones';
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
import { ToleranciasCompraDetalleDto } from '../data-access/models/tolerancias-compra.dto';
import { ToleranciasCompraApi } from '../data-access/tolerancias-compra.api';
import { RUTA_SECCION, SECCIONES_PARAMETROS, SeccionParametros } from '../parametros.secciones';

/** Porcentaje de 0 a 100 con hasta dos decimales, igual que en el backend. */
const VALIDADORES_TOLERANCIA = [
  Validators.required,
  Validators.min(0),
  Validators.max(100),
  maxDecimales(2),
];

type CampoTolerancia =
  'toleranciaPrecioPorcentaje' | 'toleranciaCantidadPorcentaje' | 'toleranciaTotalPorcentaje';

const CAMPOS: CampoTolerancia[] = [
  'toleranciaPrecioPorcentaje',
  'toleranciaCantidadPorcentaje',
  'toleranciaTotalPorcentaje',
];

const PORCENTAJE = new PorcentajePipe();

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Pestaña «Tolerancias de compra» de Parámetros (patrón de la política de devolución, mockup 11). Registro único: se
 * edita, no se crea ni se elimina. Las de precio y cantidad rigen para los productos que usan las tolerancias
 * generales; la del total, para todas las facturas (decisiones de implementación, TOLERANCIA_COMPRA).
 */
@Component({
  selector: 'app-tolerancias-page',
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
  templateUrl: './tolerancias-page.html',
  styleUrl: './parametros-page.scss',
})
export default class ToleranciasPage {
  private readonly api = inject(ToleranciasCompraApi);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly secciones = SECCIONES_PARAMETROS;

  protected readonly detalle = httpResource<Respuesta<ToleranciasCompraDetalleDto>>(
    () => this.api.obtenerUrl,
  );
  protected readonly tolerancias = computed(() =>
    this.detalle.hasValue() ? this.detalle.value().datos : null,
  );
  protected readonly errorCarga = computed(() =>
    this.detalle.error() ? textoDeError(codigoDe(this.detalle.error())) : null,
  );

  protected readonly form = this.fb.group({
    toleranciaPrecioPorcentaje: this.fb.control<number | null>(0, VALIDADORES_TOLERANCIA),
    toleranciaCantidadPorcentaje: this.fb.control<number | null>(0, VALIDADORES_TOLERANCIA),
    toleranciaTotalPorcentaje: this.fb.control<number | null>(0, VALIDADORES_TOLERANCIA),
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly bajada = computed(() => {
    const t = this.tolerancias();
    if (!t) return null;
    const { toleranciaPrecioPorcentaje: precio, toleranciaCantidadPorcentaje: cantidad } = t;
    const total = t.toleranciaTotalPorcentaje;
    if (precio === 0 && cantidad === 0 && total === 0) {
      return 'Las tolerancias están en 0 %. Todo exceso sobre la orden de compra requiere aprobación.';
    }
    const p = (valor: number) => PORCENTAJE.transform(valor, 2);
    return `Se admite un exceso del ${p(precio)} en el precio, del ${p(cantidad)} en la cantidad y del ${p(total)} en el total sobre la orden de compra.`;
  });

  constructor() {
    effect(() => {
      const t = this.tolerancias();
      if (t)
        untracked(() =>
          this.form.reset({
            toleranciaPrecioPorcentaje: t.toleranciaPrecioPorcentaje,
            toleranciaCantidadPorcentaje: t.toleranciaCantidadPorcentaje,
            toleranciaTotalPorcentaje: t.toleranciaTotalPorcentaje,
          }),
        );
    });
  }

  protected irA(seccion: string): void {
    void this.router.navigate([RUTA_SECCION[seccion as SeccionParametros]]);
  }

  protected errorDe(campo: CampoTolerancia): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    return textoDeValidacion(control.errors);
  }

  protected aviso(): string | null {
    if (!this.enviado()) return null;
    return avisoDeErrores([
      { etiqueta: 'Tolerancias de compra', errores: erroresDeSeccion(this.form, CAMPOS) },
    ]);
  }

  protected guardar(): void {
    this.enviado.set(true);
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.errorAccion.set(null);
    const valor = this.form.getRawValue();
    this.api
      .actualizar({
        toleranciaPrecioPorcentaje: Number(valor.toleranciaPrecioPorcentaje),
        toleranciaCantidadPorcentaje: Number(valor.toleranciaCantidadPorcentaje),
        toleranciaTotalPorcentaje: Number(valor.toleranciaTotalPorcentaje),
      })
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
