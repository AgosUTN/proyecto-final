import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, Drawer, InputCampo } from '@shared/ui';
import { MOTIVO_CIERRE_MAXIMO, cierreDeOracion } from '../data-access/orden-compra';

export interface DatosCierre {
  numeroOrden: string;
  proveedor: string;
}

/**
 * Drawer del cierre con faltante (RNS-OC-07): pide el motivo, obligatorio. Cierra con el motivo; quien lo abre llama a
 * la API.
 */
@Component({
  selector: 'app-cerrar-con-faltante',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Cerrar con faltante">
      <form
        id="form-cierre"
        class="formulario cierre"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec cierre__contexto">
          Orden {{ datos.numeroOrden }}, de {{ proveedor }} Al cerrarla, deja de admitir
          remitos y facturas, y lo no recibido deja de contar como pendiente. La acción no puede
          deshacerse.
        </p>
        <app-campo
          etiqueta="Motivo"
          obligatorio
          [ayuda]="'Hasta ' + motivoMaximo + ' caracteres. Queda registrado en la orden.'"
          [error]="errorMotivo()"
        >
          <textarea
            appInput
            rows="5"
            [attr.maxlength]="motivoMaximo"
            formControlName="motivo"
          ></textarea>
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Volver</button>
        <button appBoton="primario" type="submit" form="form-cierre">Cerrar con faltante</button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .cierre {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .cierre__contexto {
      margin: 0;
    }
  `,
})
export class CerrarConFaltante {
  protected readonly datos = inject<DatosCierre>(DIALOG_DATA);
  protected readonly proveedor = cierreDeOracion(this.datos.proveedor);
  protected readonly ref = inject<DialogRef<string>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly motivoMaximo = MOTIVO_CIERRE_MAXIMO;
  private readonly enviado = signal(false);

  protected readonly form = this.fb.group({
    motivo: ['', [Validators.required, Validators.maxLength(MOTIVO_CIERRE_MAXIMO)]],
  });

  protected errorMotivo(): string | null {
    const control = this.form.controls.motivo;
    if (!(this.enviado() || control.touched)) return null;
    // Un motivo con solo espacios no informa nada: la API lo recibe recortado
    if (!control.value.trim()) return 'Campo obligatorio.';
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    this.form.markAllAsTouched();
    const motivo = this.form.controls.motivo.value.trim();
    if (this.form.invalid || !motivo) return;
    this.ref.close(motivo);
  }
}
