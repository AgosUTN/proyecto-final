import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Observable, filter, map, startWith } from 'rxjs';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { diaDeHoy, sumarDias } from '@core/formatters/dia';
import { InputImporte } from '@core/formatters/importe.directive';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { atributosDe } from '@core/ventas/ticket';
import { applyServerErrors } from '@shared/forms/server-errors';
import { maxDecimales } from '@shared/forms/validators/decimales';
import { Alerta, Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import {
  DescuentoCreadoDto,
  LiquidacionAltaDto,
  SinRotacionFilaDto,
} from '../data-access/models/sin-rotacion.dto';

export interface DatosLiquidacion {
  /** Variantes elegidas en el listado de sin rotación. */
  variantes: SinRotacionFilaDto[];
  /** Crea la promoción en la API. Lo provee la página. */
  crear(dto: LiquidacionAltaDto): Observable<DescuentoCreadoDto[]>;
}

/** Vigencia propuesta de la promoción, en días (decisiones de implementación, DESCUENTO). */
export const DIAS_DE_LIQUIDACION = 30;
const NOMBRE_MAXIMO = 100;

type CampoLiquidacion = 'nombre' | 'porcentaje' | 'fechaInicio' | 'fechaFin';

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/** La fecha de fin no es anterior a la de inicio. */
function finNoAnterior(grupo: AbstractControl): ValidationErrors | null {
  const inicio = grupo.get('fechaInicio')?.value as string;
  const fin = grupo.get('fechaFin');
  if (!fin || !inicio || !fin.value) return null;
  const errores = { ...(fin.errors ?? {}) };
  if (fin.value < inicio) errores['finAnterior'] = true;
  else delete errores['finAnterior'];
  fin.setErrors(Object.keys(errores).length ? errores : null, { emitEvent: false });
  return null;
}

function variantes(cantidad: number): string {
  return cantidad === 1 ? '1 variante' : `${cantidad.toLocaleString('es-AR')} variantes`;
}

function productos(cantidad: number): string {
  return cantidad === 1 ? '1 producto' : `${cantidad.toLocaleString('es-AR')} productos`;
}

/** «Liquidación 13/12/2026»: nombre propuesto, con el día del alta. */
export function nombreDeLiquidacion(hoy: string): string {
  const [anio, mes, dia] = hoy.split('-');
  return `Liquidación ${dia}/${mes}/${anio}`;
}

/**
 * Drawer de la promoción de liquidación (CUU8.2; decisiones de implementación, DESCUENTO): un porcentaje y una vigencia
 * para las variantes elegidas en el listado de sin rotación. La API crea un descuento por variante, desde la primera
 * unidad, y los administra Configuración › Descuentos. Cierra con los descuentos creados.
 */
@Component({
  selector: 'app-crear-liquidacion',
  imports: [
    ReactiveFormsModule,
    Drawer,
    Campo,
    InputCampo,
    InputImporte,
    Boton,
    Alerta,
    ArsPipe,
    PorcentajePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Promoción de liquidación">
      <form
        id="form-liquidacion"
        class="formulario liquidacion"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec liquidacion__contexto">{{ resumen }}</p>

        <ul class="liquidacion__variantes" aria-label="Variantes de la promoción">
          @for (v of datos.variantes; track v.varianteId) {
            <li>
              <span class="liquidacion__variante">
                <span>{{ v.producto }}</span>
                <span class="t-peq t-sec"
                  ><span class="num">{{ v.codigoSku }}</span>
                  @if (atributosDe(v); as atributos) {
                    · {{ atributos }}
                  }
                </span>
              </span>
              <span class="liquidacion__cifras">
                <span class="num">{{ v.valorInmovilizado | ars }}</span>
                @if (v.descuentoVigente; as vigente) {
                  <span class="t-peq t-sec">{{ vigente.porcentaje | porcentaje: 2 }} vigente</span>
                }
              </span>
            </li>
          }
        </ul>

        @if (conPromocion > 0) {
          <app-alerta tono="adv" titulo="Promociones vigentes" rol="status">
            {{ textoConPromocion }}
          </app-alerta>
        }

        <app-campo
          etiqueta="Nombre"
          obligatorio
          ayuda="Identifica la promoción en Configuración › Descuentos."
          [error]="error('nombre')"
        >
          <input appInput type="text" [maxlength]="nombreMaximo" formControlName="nombre" />
        </app-campo>

        <app-campo
          etiqueta="Porcentaje"
          obligatorio
          sufijo="%"
          ayuda="De 0,01 a 100. Rige desde la primera unidad."
          [error]="error('porcentaje')"
        >
          <input
            appInput="num"
            appImporte
            type="text"
            inputmode="decimal"
            autocomplete="off"
            formControlName="porcentaje"
          />
        </app-campo>

        <div class="liquidacion__fila">
          <app-campo etiqueta="Desde" obligatorio [error]="error('fechaInicio')">
            <input appInput type="date" formControlName="fechaInicio" />
          </app-campo>
          <app-campo etiqueta="Hasta" obligatorio ayuda="Inclusive." [error]="error('fechaFin')">
            <input appInput type="date" [min]="valores().fechaInicio" formControlName="fechaFin" />
          </app-campo>
        </div>

        <app-alerta tono="info" titulo="Alcance de la promoción" rol="status">
          Se crea un descuento por cada variante, en todos los canales que aplican descuentos. Si
          otro descuento alcanza a la misma variante, rige el de mayor beneficio y no se suman.
        </app-alerta>

        @if (errorAccion(); as mensaje) {
          <app-alerta tono="error" rol="alert">{{ mensaje }}</app-alerta>
        }
      </form>

      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-liquidacion" [cargando]="guardando()">
          Crear promoción
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .liquidacion {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .liquidacion__contexto {
      margin: 0;
    }
    .liquidacion__variantes {
      margin: 0;
      padding: 0;
      list-style: none;
      max-height: 240px;
      overflow-y: auto;
      border: 1px solid var(--borde);
      border-radius: var(--r-sm);

      li {
        display: flex;
        justify-content: space-between;
        gap: var(--esp-3);
        padding: var(--esp-2) var(--esp-3);
      }
      li + li {
        border-top: 1px solid var(--borde);
      }
    }
    .liquidacion__variante,
    .liquidacion__cifras {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .liquidacion__cifras {
      align-items: flex-end;
      flex-shrink: 0;
    }
    .liquidacion__fila {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--esp-4);
    }
  `,
})
export class CrearLiquidacion {
  protected readonly datos = inject<DatosLiquidacion>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<DescuentoCreadoDto[]>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly atributosDe = atributosDe;
  protected readonly nombreMaximo = NOMBRE_MAXIMO;

  protected readonly resumen = this.textoResumen();
  protected readonly conPromocion = this.datos.variantes.filter((v) => v.descuentoVigente).length;
  protected readonly textoConPromocion =
    this.conPromocion === 1
      ? 'Una de las variantes ya tiene una promoción vigente. Si la nueva es mayor, la reemplaza mientras ambas rijan.'
      : `${this.conPromocion} de las variantes ya tienen una promoción vigente. Si la nueva es mayor, la reemplaza mientras ambas rijan.`;

  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly form = this.formulario();
  protected readonly valores = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue()),
    ),
    { initialValue: this.form.getRawValue() },
  );

  protected error(campo: CampoLiquidacion): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['finAnterior'])
      return 'La fecha de fin no puede ser anterior a la de inicio.';
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    if (this.guardando()) return;
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.guardando.set(true);
    this.errorAccion.set(null);
    const v = this.form.getRawValue();
    // Los validadores garantizan el porcentaje
    const dto: LiquidacionAltaDto = {
      nombre: v.nombre,
      porcentaje: v.porcentaje as number,
      fechaInicio: v.fechaInicio,
      fechaFin: v.fechaFin,
      varianteIds: this.datos.variantes.map((variante) => variante.varianteId),
    };
    this.datos
      .crear(dto)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (descuentos) => this.ref.close(descuentos),
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.form, error))
            this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  private textoResumen(): string {
    const elegidas = this.datos.variantes;
    const total = elegidas.reduce((suma, v) => suma + v.valorInmovilizado, 0);
    const cantidadProductos = new Set(elegidas.map((v) => v.productoId)).size;
    return (
      `${variantes(elegidas.length)} de ${productos(cantidadProductos)}, ` +
      `con un valor inmovilizado de ${formatearArs(total)} al costo vigente.`
    );
  }

  private formulario() {
    const hoy = diaDeHoy();
    return this.fb.group(
      {
        nombre: [
          nombreDeLiquidacion(hoy),
          [Validators.required, Validators.maxLength(NOMBRE_MAXIMO)],
        ],
        porcentaje: this.fb.control<number | null>(null, [
          Validators.required,
          Validators.min(0.01),
          Validators.max(100),
          maxDecimales(2),
        ]),
        fechaInicio: [hoy, Validators.required],
        fechaFin: [sumarDias(hoy, DIAS_DE_LIQUIDACION), Validators.required],
      },
      { validators: finNoAnterior },
    );
  }
}

/** Abre el drawer de la promoción de liquidación. Emite los descuentos creados; si se cancela, no emite. */
export function abrirCrearLiquidacion(
  dialogo: DialogoService,
  datos: DatosLiquidacion,
): Observable<DescuentoCreadoDto[]> {
  return dialogo
    .abrirDrawer<CrearLiquidacion, DatosLiquidacion, DescuentoCreadoDto[]>(CrearLiquidacion, {
      data: datos,
      etiqueta: 'Promoción de liquidación',
    })
    .closed.pipe(filter((d): d is DescuentoCreadoDto[] => d !== undefined));
}
