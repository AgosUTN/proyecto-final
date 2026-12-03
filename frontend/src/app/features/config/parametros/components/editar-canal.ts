import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { CanalVentaEdicionDto, CanalVentaFilaDto } from '../data-access/models/canal-venta.dto';
import { NOMBRE_CANAL } from '../data-access/nombres';
import { VALIDADORES_COMISION, textoDeComision } from './comision';

/** Drawer de edición de un canal de venta. Cierra con los datos editados; quien lo abre llama a la API. */
@Component({
  selector: 'app-editar-canal',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="'Editar canal ' + nombre">
      <form id="form-canal" class="formulario editar" [formGroup]="form" (ngSubmit)="confirmar()" novalidate>
        <p class="t-sec">
          El nombre del canal es fijo. La comisión es informativa y no se descuenta del importe de
          las ventas.
        </p>
        <app-campo
          etiqueta="Comisión"
          sufijo="%"
          obligatorio
          ayuda="De 0 a 100, con hasta dos decimales."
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
          <input type="checkbox" formControlName="esAutomatizado" />
          <span>
            Automatizado
            <span class="check__detalle"
              >Las ventas del canal generan el pedido sin carga manual.</span
            >
          </span>
        </label>
        <label class="check">
          <input type="checkbox" formControlName="requiereEnvio" />
          <span>
            Requiere envío
            <span class="check__detalle">Las ventas del canal se entregan mediante un envío.</span>
          </span>
        </label>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-canal">Guardar cambios</button>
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
export class EditarCanal {
  protected readonly canal = inject<CanalVentaFilaDto>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<CanalVentaEdicionDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly nombre = NOMBRE_CANAL[this.canal.nombre];
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    comisionPorcentaje: [this.canal.comisionPorcentaje, VALIDADORES_COMISION],
    esAutomatizado: [this.canal.esAutomatizado],
    requiereEnvio: [this.canal.requiereEnvio],
  });

  protected errorComision(): string | null {
    const control = this.form.controls.comisionPorcentaje;
    if (!(control.touched || this.enviado())) return null;
    return textoDeComision(control.errors) ?? textoDeValidacion(control.errors);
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

/** Abre el drawer y emite los datos editados si se confirma. Si se cancela, no emite. */
export function abrirEditarCanal(
  dialogo: DialogoService,
  canal: CanalVentaFilaDto,
): Observable<CanalVentaEdicionDto> {
  return dialogo
    .abrirDrawer<EditarCanal, CanalVentaFilaDto, CanalVentaEdicionDto>(EditarCanal, {
      data: canal,
      etiqueta: `Editar el canal de venta ${NOMBRE_CANAL[canal.nombre]}`,
    })
    .closed.pipe(filter((dto): dto is CanalVentaEdicionDto => dto !== undefined));
}
