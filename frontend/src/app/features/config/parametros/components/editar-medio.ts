import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { PorcentajePipe } from '@core/formatters/porcentaje.pipe';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { MedioPagoEdicionDto, MedioPagoFilaDto } from '../data-access/models/medio-pago.dto';
import { NOMBRE_MEDIO } from '../data-access/nombres';
import { VALIDADORES_COMISION } from './comision';

export interface DatosEditarMedio {
  medio: MedioPagoFilaDto;
  /** Abre en solo lectura («Ver»): con «Cerrar» y, si `puedeEditar`, «Editar», que pasa el mismo drawer a edición. */
  lectura?: boolean;
  puedeEditar?: boolean;
}

/**
 * Drawer de un medio de pago: edición y, desde «Ver», solo lectura (design-system.md, «Ver y solo
 * lectura»). Cierra con los datos editados; quien lo abre llama a la API.
 */
@Component({
  selector: 'app-editar-medio',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, PorcentajePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="(lectura() ? 'Medio ' : 'Editar medio ') + nombre">
      <form
        id="form-medio"
        class="formulario editar"
        [class.formulario--lectura]="lectura()"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          El nombre del medio de pago es fijo. La comisión es informativa y no se descuenta del
          importe de las ventas.
        </p>
        <app-campo
          etiqueta="Comisión"
          sufijo="%"
          obligatorio
          ayuda="De 0 a 100, con hasta dos decimales."
          [valorLectura]="lectura() ? (medio.comisionPorcentaje | porcentaje: 2) : null"
          [error]="errorComision()"
        >
          <input
            appInput="num"
            type="number"
            inputmode="decimal"
            min="0"
            max="100"
            step="0.01"
            formControlName="comisionPorcentaje"
          />
        </app-campo>
        <label class="check">
          <input type="checkbox" formControlName="requiereProcesamiento" />
          <span>
            Requiere procesamiento
            <span class="check__detalle"
              >Los cobros del medio se concilian con el procesador de pagos.</span
            >
          </span>
        </label>
      </form>
      <ng-container drawer-pie>
        @if (lectura()) {
          <button appBoton="terciario" type="button" (click)="ref.close()">Cerrar</button>
          @if (puedeEditar) {
            <button appBoton="primario" type="button" (click)="editar()">Editar</button>
          }
        } @else {
          <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
          <button appBoton="primario" type="submit" form="form-medio">Guardar cambios</button>
        }
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .editar {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
  `,
})
export class EditarMedio {
  private readonly datos = inject<DatosEditarMedio>(DIALOG_DATA);
  protected readonly medio = this.datos.medio;
  protected readonly puedeEditar = this.datos.puedeEditar ?? false;
  protected readonly lectura = signal(this.datos.lectura ?? false);
  protected readonly ref = inject<DialogRef<MedioPagoEdicionDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly nombre = NOMBRE_MEDIO[this.medio.nombre];
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    comisionPorcentaje: [this.medio.comisionPorcentaje, VALIDADORES_COMISION],
    requiereProcesamiento: [this.medio.requiereProcesamiento],
  });

  constructor() {
    if (this.lectura()) this.form.disable();
  }

  /** Pasa de la vista en solo lectura a la edición, en el mismo drawer. */
  protected editar(): void {
    this.lectura.set(false);
    this.form.enable();
  }

  protected errorComision(): string | null {
    const control = this.form.controls.comisionPorcentaje;
    if (!(control.touched || this.enviado())) return null;
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.ref.close(this.form.getRawValue());
  }
}

/**
 * Abre el drawer en edición o, con `lectura`, en solo lectura («Ver»). Emite los datos editados si se confirma; si se
 * cierra o se cancela, no emite.
 */
export function abrirEditarMedio(
  dialogo: DialogoService,
  medio: MedioPagoFilaDto,
  opciones: { lectura?: boolean; puedeEditar?: boolean } = {},
): Observable<MedioPagoEdicionDto> {
  return dialogo
    .abrirDrawer<EditarMedio, DatosEditarMedio, MedioPagoEdicionDto>(EditarMedio, {
      data: { medio, ...opciones },
      etiqueta: opciones.lectura
        ? `Medio de pago ${NOMBRE_MEDIO[medio.nombre]}`
        : `Editar el medio de pago ${NOMBRE_MEDIO[medio.nombre]}`,
    })
    .closed.pipe(filter((dto): dto is MedioPagoEdicionDto => dto !== undefined));
}
