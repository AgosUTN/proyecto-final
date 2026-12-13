import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { cantidad } from '@core/formatters/texto';
import { textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, DialogoService, Drawer, InputCampo, Segmentado } from '@shared/ui';
import {
  RecepcionDevolucionDto,
  RechazoRecepcionDto,
} from '../data-access/models/devoluciones.dto';

export interface DatosRecepcion {
  numero: string;
  producto: string;
  unidades: number;
  /** `rechazo`: la mercadería no corresponde a lo aprobado y la devolución se rechaza en la recepción. */
  modo: 'recepcion' | 'rechazo';
}

type Aptitud = 'APTA' | 'NO_APTA';

/**
 * Drawer de la recepción de la mercadería devuelta (CUU10.2). En la recepción, la mercadería entra al stock
 * (RNS-VMO-02); la que no es apta para la venta sale como pérdida, con las observaciones como motivo. En el rechazo,
 * no hay movimiento de stock ni reintegro (RNS-DEV-08), y las observaciones son obligatorias.
 */
@Component({
  selector: 'app-recibir-devolucion',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Segmentado],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="titulo">
      <form
        id="form-recepcion"
        class="formulario recepcion"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">{{ resumen }}</p>
        @if (datos.modo === 'recepcion') {
          <div class="recepcion__grupo">
            <span class="t-etiqueta">Estado de la mercadería</span>
            <app-segmentado
              etiqueta="Estado de la mercadería"
              completo
              [opciones]="aptitudes"
              [valor]="form.controls.aptitud.value"
              (valorChange)="elegir($event)"
            />
            <p class="t-peq t-sec">
              {{
                form.controls.aptitud.value === 'APTA'
                  ? 'Las unidades vuelven al stock disponible para la venta.'
                  : 'Las unidades se registran en el stock y salen como pérdida, con las observaciones como motivo.'
              }}
            </p>
          </div>
        }
        <app-campo
          etiqueta="Observaciones"
          [obligatorio]="observacionesObligatorias()"
          [ayuda]="ayuda()"
          [error]="errorObservaciones()"
        >
          <textarea appInput rows="5" maxlength="500" formControlName="observaciones"></textarea>
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button
          [appBoton]="datos.modo === 'rechazo' ? 'peligro' : 'primario'"
          type="submit"
          form="form-recepcion"
        >
          {{ datos.modo === 'rechazo' ? 'Rechazar en la recepción' : 'Registrar recepción' }}
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .recepcion {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .recepcion__grupo {
      display: flex;
      flex-direction: column;
      gap: var(--esp-2);
    }
    .recepcion p {
      margin: 0;
    }
  `,
})
export class RecibirDevolucion {
  protected readonly datos = inject<DatosRecepcion>(DIALOG_DATA);
  protected readonly ref =
    inject<DialogRef<RecepcionDevolucionDto | RechazoRecepcionDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly titulo =
    this.datos.modo === 'rechazo'
      ? `Rechazar en la recepción la devolución ${this.datos.numero}`
      : `Registrar la recepción de la devolución ${this.datos.numero}`;
  protected readonly resumen = `${cantidad(this.datos.unidades, 'unidad', 'unidades')} de ${this.datos.producto}.`;
  protected readonly aptitudes: { valor: Aptitud; etiqueta: string }[] = [
    { valor: 'APTA', etiqueta: 'Apta para la venta' },
    { valor: 'NO_APTA', etiqueta: 'No apta' },
  ];
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    aptitud: this.fb.control<Aptitud>('APTA'),
    observaciones: [
      '',
      this.datos.modo === 'rechazo'
        ? [Validators.required, Validators.maxLength(500)]
        : [Validators.maxLength(500)],
    ],
  });

  protected observacionesObligatorias(): boolean {
    return this.datos.modo === 'rechazo' || this.form.controls.aptitud.value === 'NO_APTA';
  }

  protected ayuda(): string {
    if (this.datos.modo === 'rechazo') {
      return 'Obligatorias: la diferencia entre la mercadería recibida y la aprobada.';
    }
    return this.observacionesObligatorias()
      ? 'Obligatorias: el estado de la mercadería, que queda como motivo de la pérdida.'
      : 'Opcionales.';
  }

  protected elegir(valor: string): void {
    this.form.controls.aptitud.setValue(valor as Aptitud);
    const observaciones = this.form.controls.observaciones;
    observaciones.setValidators(
      this.observacionesObligatorias()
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
    const { aptitud, observaciones } = this.form.getRawValue();
    const texto = observaciones.trim();
    this.ref.close(
      this.datos.modo === 'rechazo'
        ? { observaciones: texto }
        : { aptoReingreso: aptitud === 'APTA', observaciones: texto || null },
    );
  }
}

/** Abre el drawer de la recepción. Emite la recepción confirmada; si se cierra o se cancela, no emite. */
export function abrirRecibirDevolucion(
  dialogo: DialogoService,
  datos: Omit<DatosRecepcion, 'modo'>,
): Observable<RecepcionDevolucionDto> {
  return abrir<RecepcionDevolucionDto>(dialogo, { ...datos, modo: 'recepcion' });
}

/** Abre el drawer del rechazo en la recepción. Emite las observaciones; si se cierra o se cancela, no emite. */
export function abrirRechazarRecepcion(
  dialogo: DialogoService,
  datos: Omit<DatosRecepcion, 'modo'>,
): Observable<RechazoRecepcionDto> {
  return abrir<RechazoRecepcionDto>(dialogo, { ...datos, modo: 'rechazo' });
}

function abrir<T>(dialogo: DialogoService, datos: DatosRecepcion): Observable<T> {
  return dialogo
    .abrirDrawer<RecibirDevolucion, DatosRecepcion, T>(RecibirDevolucion, {
      data: datos,
      etiqueta:
        datos.modo === 'rechazo'
          ? `Rechazar en la recepción la devolución ${datos.numero}`
          : `Registrar la recepción de la devolución ${datos.numero}`,
    })
    .closed.pipe(filter((dto): dto is T => dto !== undefined));
}
