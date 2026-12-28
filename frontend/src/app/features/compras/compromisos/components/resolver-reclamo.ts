import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { cierreDeOracion } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError } from '@core/http/error-catalog';
import { Alerta, Boton, Campo, Drawer, InputCampo } from '@shared/ui';
import { CompromisosApi } from '../data-access/compromisos.api';
import { CompromisoDetalleDto } from '../data-access/models/compromiso.dto';

/** Drawer que resuelve el reclamo de un compromiso: muestra su motivo y lo devuelve a pendiente de pago. */
@Component({
  selector: 'app-resolver-reclamo',
  imports: [Drawer, Campo, InputCampo, Alerta, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Resolver reclamo">
      <div class="formulario resolver">
        <p class="t-sec resolver__contexto">{{ datos.identificador }}, de {{ proveedor }}</p>
        @if (errorAccion(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="El reclamo no se resolvió.">{{
            mensaje
          }}</app-alerta>
        }
        <app-campo etiqueta="Motivo del reclamo">
          <textarea appInput rows="4" disabled [value]="datos.motivoReclamo ?? ''"></textarea>
        </app-campo>
        <p class="formulario__nota">
          El compromiso vuelve a estar pendiente de pago, con el mismo vencimiento y el mismo
          importe. La diferencia que reconoce el proveedor se registra con una nota de crédito.
        </p>
      </div>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="button" [cargando]="guardando()" (click)="confirmar()">
          Resolver reclamo
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .resolver {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .resolver__contexto {
      margin: 0;
    }
  `,
})
export class ResolverReclamo {
  protected readonly datos = inject<CompromisoDetalleDto>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<CompromisoDetalleDto>>(DialogRef);
  private readonly api = inject(CompromisosApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly proveedor = cierreDeOracion(this.datos.proveedor);
  protected readonly guardando = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected confirmar(): void {
    if (this.guardando()) return;
    this.guardando.set(true);
    this.errorAccion.set(null);
    this.api
      .resolverReclamo(this.datos.id)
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
