import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { formatearArs } from '@core/formatters/ars.pipe';
import { textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, DialogoService, Drawer, InputCampo, Segmentado } from '@shared/ui';
import { EvaluacionDevolucionDto } from '../data-access/models/devoluciones.dto';

export interface DatosEvaluacion {
  numero: string;
  /** Envío cobrado en la venta; con 0, la evaluación no ofrece reembolsarlo. */
  totalEnvio: number;
  /** RNS-DEV-09: se propone reembolsar el envío cuando se devuelve toda la compra, por un motivo imputable o por arrepentimiento. */
  reembolsaEnvioPropuesto: boolean;
}

type Decision = 'APROBAR' | 'RECHAZAR';

/**
 * Drawer de la evaluación de una devolución (CUU10.4): aprueba o rechaza, con observaciones obligatorias en el rechazo
 * (RNS-EVAL-03), y decide si se reembolsa el envío de la venta (RNS-DEV-09).
 */
@Component({
  selector: 'app-evaluar-devolucion',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Segmentado],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="'Evaluar la devolución ' + datos.numero">
      <form
        id="form-evaluacion"
        class="formulario evaluacion"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <div class="evaluacion__grupo">
          <span class="t-etiqueta">Resolución</span>
          <app-segmentado
            etiqueta="Resolución"
            completo
            [opciones]="decisiones"
            [valor]="form.controls.decision.value"
            (valorChange)="elegir($event)"
          />
        </div>
        @if (datos.totalEnvio > 0 && form.controls.decision.value === 'APROBAR') {
          <label class="check">
            <input type="checkbox" formControlName="reembolsaEnvio" />
            <span>Reembolsar el envío de la venta, de {{ envio }}.</span>
          </label>
          <p class="t-peq t-sec">
            {{
              datos.reembolsaEnvioPropuesto
                ? 'Se propone el reembolso porque se devuelve toda la compra por un motivo imputable al negocio o por arrepentimiento.'
                : 'Se propone no reembolsarlo: no se devuelve toda la compra o el motivo no lo justifica. Puede indicarse lo contrario.'
            }}
            El envío se reembolsa una sola vez por venta, entre las devoluciones y las notas de
            crédito.
          </p>
        }
        <app-campo
          etiqueta="Observaciones"
          [obligatorio]="form.controls.decision.value === 'RECHAZAR'"
          [ayuda]="
            form.controls.decision.value === 'RECHAZAR'
              ? 'Obligatorias en el rechazo: el motivo de la decisión.'
              : 'Opcionales.'
          "
          [error]="errorObservaciones()"
        >
          <textarea appInput rows="5" maxlength="500" formControlName="observaciones"></textarea>
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button
          [appBoton]="form.controls.decision.value === 'RECHAZAR' ? 'peligro' : 'primario'"
          type="submit"
          form="form-evaluacion"
        >
          {{
            form.controls.decision.value === 'RECHAZAR'
              ? 'Rechazar devolución'
              : 'Aprobar devolución'
          }}
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .evaluacion {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .evaluacion__grupo {
      display: flex;
      flex-direction: column;
      gap: var(--esp-2);
    }
    .evaluacion p {
      margin: 0;
    }
  `,
})
export class EvaluarDevolucion {
  protected readonly datos = inject<DatosEvaluacion>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<EvaluacionDevolucionDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly envio = formatearArs(this.datos.totalEnvio);
  protected readonly decisiones: { valor: Decision; etiqueta: string }[] = [
    { valor: 'APROBAR', etiqueta: 'Aprobar' },
    { valor: 'RECHAZAR', etiqueta: 'Rechazar' },
  ];
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    decision: this.fb.control<Decision>('APROBAR'),
    reembolsaEnvio: this.datos.reembolsaEnvioPropuesto,
    observaciones: ['', Validators.maxLength(500)],
  });

  protected elegir(valor: string): void {
    this.form.controls.decision.setValue(valor as Decision);
    const observaciones = this.form.controls.observaciones;
    observaciones.setValidators(
      valor === 'RECHAZAR'
        ? [Validators.required, Validators.maxLength(500)]
        : [Validators.maxLength(500)],
    );
    observaciones.updateValueAndValidity();
  }

  protected errorObservaciones(): string | null {
    const control = this.form.controls.observaciones;
    if (!(control.touched || this.enviado())) return null;
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { decision, reembolsaEnvio, observaciones } = this.form.getRawValue();
    const aprobada = decision === 'APROBAR';
    this.ref.close({
      devolucionAprobada: aprobada,
      ...(aprobada && this.datos.totalEnvio > 0 && { reembolsaEnvio }),
      observaciones: observaciones.trim() || null,
    });
  }
}

/** Abre el drawer de la evaluación. Emite la evaluación confirmada; si se cierra o se cancela, no emite. */
export function abrirEvaluarDevolucion(
  dialogo: DialogoService,
  datos: DatosEvaluacion,
): Observable<EvaluacionDevolucionDto> {
  return dialogo
    .abrirDrawer<EvaluarDevolucion, DatosEvaluacion, EvaluacionDevolucionDto>(EvaluarDevolucion, {
      data: datos,
      etiqueta: `Evaluar la devolución ${datos.numero}`,
    })
    .closed.pipe(filter((dto): dto is EvaluacionDevolucionDto => dto !== undefined));
}
