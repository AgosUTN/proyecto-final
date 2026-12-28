import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { InputImporte } from '@core/formatters/importe.directive';
import { textoDeValidacion } from '@core/http/error-catalog';
import { maxDecimales } from '@shared/forms/validators/decimales';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { ConfiguracionEnvioEdicionDto } from '../data-access/models/tarifa-envio.dto';

/** Importe máximo de la columna DECIMAL(12,2), igual que en el backend. */
const MONTO_MAXIMO = 9_999_999_999.99;

/**
 * Drawer del monto mínimo para el envío gratuito (RNS-VENTA-15). Cierra con el monto editado; quien lo abre llama a la
 * API.
 */
@Component({
  selector: 'app-editar-envio-gratis',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, InputImporte, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Editar el envío gratuito">
      <form
        id="form-envio-gratis"
        class="formulario editar"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          Cuando el total de una venta sin el envío alcanza este monto, el sistema propone el envío
          sin costo, en todas las provincias. Quien registra la venta puede modificarlo.
        </p>
        <app-campo
          etiqueta="Monto mínimo para el envío gratuito"
          prefijo="$"
          ayuda="Opcional. Sin monto, no se propone el envío gratuito."
          [error]="error()"
        >
          <input
            appInput="num"
            appImporte
            type="text"
            inputmode="decimal"
            autocomplete="off"
            formControlName="montoMinimoEnvioGratis"
          />
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-envio-gratis">Guardar cambios</button>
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
export class EditarEnvioGratis {
  private readonly monto = inject<number | null>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ConfiguracionEnvioEdicionDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    montoMinimoEnvioGratis: this.fb.control<number | null>(this.monto, [
      Validators.min(0),
      Validators.max(MONTO_MAXIMO),
      maxDecimales(2),
    ]),
  });

  protected error(): string | null {
    const control = this.form.controls.montoMinimoEnvioGratis;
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

/** Abre el drawer. Emite el monto editado si se confirma; si se cierra o se cancela, no emite. */
export function abrirEditarEnvioGratis(
  dialogo: DialogoService,
  monto: number | null,
): Observable<ConfiguracionEnvioEdicionDto> {
  return dialogo
    .abrirDrawer<EditarEnvioGratis, number | null, ConfiguracionEnvioEdicionDto>(
      EditarEnvioGratis,
      {
        data: monto,
        etiqueta: 'Editar el monto mínimo para el envío gratuito',
      },
    )
    .closed.pipe(filter((dto): dto is ConfiguracionEnvioEdicionDto => dto !== undefined));
}
