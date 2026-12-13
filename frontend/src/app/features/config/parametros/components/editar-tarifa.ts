import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { NOMBRE_PROVINCIA } from '@core/estados/nombres';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { textoDeValidacion } from '@core/http/error-catalog';
import { maxDecimales } from '@shared/forms/validators/decimales';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { TarifaEnvioEdicionDto, TarifaEnvioFilaDto } from '../data-access/models/tarifa-envio.dto';

/** Importe máximo de la columna DECIMAL(12,2), igual que en el backend. */
const MONTO_MAXIMO = 9_999_999_999.99;
/** Días de entrega: de 0 a 60, igual que en el backend. */
export const DIAS_ENTREGA_MAXIMOS = 60;

export interface DatosEditarTarifa {
  tarifa: TarifaEnvioFilaDto;
  /** Abre en solo lectura («Ver»): con «Cerrar» y, si `puedeEditar`, «Editar», que pasa el mismo drawer a edición. */
  lectura?: boolean;
  puedeEditar?: boolean;
}

/**
 * Drawer de la tarifa de envío de una provincia: edición y, desde «Ver», solo lectura (design-system.md, «Ver y solo
 * lectura»). Cierra con los datos editados; quien lo abre llama a la API.
 */
@Component({
  selector: 'app-editar-tarifa',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, InputImporte, Boton, ArsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="(lectura() ? 'Tarifa de ' : 'Editar la tarifa de ') + provincia">
      <form
        id="form-tarifa"
        class="formulario editar"
        [class.formulario--lectura]="lectura()"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          La tarifa propone el importe del envío de las ventas con destino en la provincia, que
          quien registra la venta puede modificar. Los días de entrega determinan la fecha de
          entrega estimada del pedido.
        </p>
        <app-campo
          etiqueta="Importe del envío"
          prefijo="$"
          ayuda="Opcional. Sin importe, el envío se informa en cada venta."
          [valorLectura]="
            lectura() ? (tarifa.importe === null ? 'Sin importe' : (tarifa.importe | ars)) : null
          "
          [lecturaTexto]="tarifa.importe === null"
          [error]="errorDe('importe')"
        >
          <input
            appInput="num"
            appImporte
            type="text"
            inputmode="decimal"
            autocomplete="off"
            formControlName="importe"
          />
        </app-campo>
        <app-campo
          etiqueta="Días de entrega"
          sufijo="días"
          obligatorio
          [ayuda]="'Días corridos desde la venta, de 0 a ' + diasMaximos + '.'"
          [valorLectura]="lectura() ? textoDias(tarifa.diasEntrega) : null"
          [error]="errorDe('diasEntrega')"
        >
          <input
            appInput="num"
            type="number"
            inputmode="numeric"
            min="0"
            [max]="diasMaximos"
            step="1"
            formControlName="diasEntrega"
          />
        </app-campo>
      </form>
      <ng-container drawer-pie>
        @if (lectura()) {
          <button appBoton="terciario" type="button" (click)="ref.close()">Cerrar</button>
          @if (puedeEditar) {
            <button appBoton="primario" type="button" (click)="editar()">Editar</button>
          }
        } @else {
          <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
          <button appBoton="primario" type="submit" form="form-tarifa">Guardar cambios</button>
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
export class EditarTarifa {
  private readonly datos = inject<DatosEditarTarifa>(DIALOG_DATA);
  protected readonly tarifa = this.datos.tarifa;
  protected readonly puedeEditar = this.datos.puedeEditar ?? false;
  protected readonly lectura = signal(this.datos.lectura ?? false);
  protected readonly ref = inject<DialogRef<TarifaEnvioEdicionDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly provincia = NOMBRE_PROVINCIA[this.tarifa.provincia];
  protected readonly diasMaximos = DIAS_ENTREGA_MAXIMOS;
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    importe: this.fb.control<number | null>(this.tarifa.importe, [
      Validators.min(0),
      Validators.max(MONTO_MAXIMO),
      maxDecimales(2),
    ]),
    diasEntrega: [
      this.tarifa.diasEntrega,
      [
        Validators.required,
        Validators.min(0),
        Validators.max(DIAS_ENTREGA_MAXIMOS),
        Validators.pattern(/^\d+$/),
      ],
    ],
  });

  constructor() {
    if (this.lectura()) this.form.disable();
  }

  protected textoDias(dias: number): string {
    return dias === 1 ? '1 día' : `${dias} días`;
  }

  /** Pasa de la vista en solo lectura a la edición, en el mismo drawer. */
  protected editar(): void {
    this.lectura.set(false);
    this.form.enable();
  }

  protected errorDe(campo: 'importe' | 'diasEntrega'): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['pattern']) return 'Ingresar una cantidad entera de días.';
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { importe, diasEntrega } = this.form.getRawValue();
    this.ref.close({ importe, diasEntrega: Number(diasEntrega) });
  }
}

/**
 * Abre el drawer en edición o, con `lectura`, en solo lectura («Ver»). Emite los datos editados si se confirma; si se
 * cierra o se cancela, no emite.
 */
export function abrirEditarTarifa(
  dialogo: DialogoService,
  tarifa: TarifaEnvioFilaDto,
  opciones: { lectura?: boolean; puedeEditar?: boolean } = {},
): Observable<TarifaEnvioEdicionDto> {
  const provincia = NOMBRE_PROVINCIA[tarifa.provincia];
  return dialogo
    .abrirDrawer<EditarTarifa, DatosEditarTarifa, TarifaEnvioEdicionDto>(EditarTarifa, {
      data: { tarifa, ...opciones },
      etiqueta: opciones.lectura
        ? `Tarifa de envío de ${provincia}`
        : `Editar la tarifa de envío de ${provincia}`,
    })
    .closed.pipe(filter((dto): dto is TarifaEnvioEdicionDto => dto !== undefined));
}
