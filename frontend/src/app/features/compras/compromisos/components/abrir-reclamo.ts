import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { cierreDeOracion } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Alerta, Boton, Campo, Drawer, InputCampo } from '@shared/ui';
import { CompromisosApi } from '../data-access/compromisos.api';
import { CompromisoDetalleDto, CompromisoFilaDto } from '../data-access/models/compromiso.dto';

const MOTIVO_MAXIMO = 500;

/**
 * Drawer que abre un reclamo sobre un compromiso (RNS-CPG-06, mockup 14). Impide su pago hasta que se resuelve y no
 * detiene la mora. Cierra con el compromiso actualizado.
 */
@Component({
  selector: 'app-abrir-reclamo',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Alerta, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Abrir reclamo">
      <form
        id="form-reclamo"
        class="formulario reclamo"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec reclamo__contexto">{{ datos.identificador }}, de {{ proveedor }}</p>
        <app-alerta tono="adv" titulo="El compromiso no puede pagarse mientras esté en reclamo.">
          El vencimiento no cambia y el interés por mora se sigue calculando.
        </app-alerta>
        @if (errorAccion(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="El reclamo no se abrió.">{{
            mensaje
          }}</app-alerta>
        }
        <app-campo
          etiqueta="Motivo"
          obligatorio
          ayuda="Queda registrado en el historial del compromiso junto con el usuario."
          [error]="error()"
        >
          <textarea
            appInput
            rows="4"
            [attr.maxlength]="motivoMaximo"
            formControlName="motivo"
          ></textarea>
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-reclamo" [cargando]="guardando()">
          Abrir reclamo
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .reclamo {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .reclamo__contexto {
      margin: 0;
    }
  `,
})
export class AbrirReclamo {
  protected readonly datos =
    inject<Pick<CompromisoFilaDto, 'id' | 'identificador' | 'proveedor'>>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<CompromisoDetalleDto>>(DialogRef);
  private readonly api = inject(CompromisosApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly motivoMaximo = MOTIVO_MAXIMO;
  protected readonly proveedor = cierreDeOracion(this.datos.proveedor);
  protected readonly form = inject(NonNullableFormBuilder).group({
    motivo: ['', [Validators.required, Validators.maxLength(MOTIVO_MAXIMO)]],
  });
  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected error(): string | null {
    const control = this.form.controls.motivo;
    if (!(control.touched || this.enviado())) return null;
    return control.value.trim() ? textoDeValidacion(control.errors) : 'Campo obligatorio.';
  }

  protected confirmar(): void {
    this.enviado.set(true);
    const motivo = this.form.controls.motivo.value.trim();
    if (this.form.invalid || !motivo || this.guardando()) return;
    this.guardando.set(true);
    this.errorAccion.set(null);
    this.api
      .abrirReclamo(this.datos.id, motivo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (compromiso) => this.ref.close(compromiso),
        error: (error: unknown) => {
          this.guardando.set(false);
          this.errorAccion.set(textoDeError(error instanceof ApiError ? error.code : ''));
        },
      });
  }
}
