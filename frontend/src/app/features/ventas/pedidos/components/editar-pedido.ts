import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { InputImporte } from '@core/formatters/importe.directive';
import { textoDeValidacion } from '@core/http/error-catalog';
import { maxDecimales } from '@shared/forms/validators/decimales';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { PedidoDetalleDto, PedidoEdicionDto } from '../data-access/models/pedidos.dto';

const MONTO_MAXIMO = 9_999_999_999.99;

/** Antes del despacho, la fecha estimada se modifica; desde el despacho, el seguimiento y el costo del operador. */
const ANTES_DEL_DESPACHO: readonly PedidoDetalleDto['estado'][] = [
  'PENDIENTE_PREPARACION',
  'PREPARADO',
];

/**
 * Drawer de los datos que se modifican después de crearse el pedido (decisiones de implementación, PEDIDO). Muestra
 * solo los que admite su estado. Cierra con el pedido editado; quien lo abre llama a la API.
 */
@Component({
  selector: 'app-editar-pedido',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, InputImporte, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="'Editar el pedido de la venta ' + pedido.venta">
      <form
        id="form-pedido"
        class="formulario editar"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        @if (antesDelDespacho) {
          <app-campo
            etiqueta="Fecha de entrega estimada"
            obligatorio
            ayuda="Se modifica hasta el despacho del pedido."
            [error]="errorDe('fechaEntregaEstimada')"
          >
            <input appInput type="date" formControlName="fechaEntregaEstimada" />
          </app-campo>
        } @else {
          <app-campo
            etiqueta="Código de seguimiento"
            ayuda="El que informa el operador logístico."
            [error]="errorDe('codigoSeguimiento')"
          >
            <input appInput type="text" autocomplete="off" formControlName="codigoSeguimiento" />
          </app-campo>
          <app-campo
            etiqueta="Costo del operador"
            prefijo="$"
            ayuda="Informativo: no modifica los importes de la venta."
            [error]="errorDe('costoEnvioOperador')"
          >
            <input
              appInput="num"
              appImporte
              type="text"
              inputmode="decimal"
              autocomplete="off"
              formControlName="costoEnvioOperador"
            />
          </app-campo>
        }
        <app-campo
          etiqueta="Observaciones"
          ayuda="Opcional, hasta 500 caracteres."
          [error]="errorDe('observaciones')"
        >
          <textarea appInput rows="5" formControlName="observaciones"></textarea>
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-pedido">Guardar cambios</button>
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
export class EditarPedido {
  protected readonly pedido = inject<PedidoDetalleDto>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PedidoEdicionDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly antesDelDespacho = ANTES_DEL_DESPACHO.includes(this.pedido.estado);
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    fechaEntregaEstimada: [this.pedido.fechaEntregaEstimada, Validators.required],
    codigoSeguimiento: [this.pedido.codigoSeguimiento ?? '', Validators.maxLength(100)],
    costoEnvioOperador: this.fb.control<number | null>(this.pedido.costoEnvioOperador, [
      Validators.min(0),
      Validators.max(MONTO_MAXIMO),
      maxDecimales(2),
    ]),
    observaciones: [this.pedido.observaciones ?? '', Validators.maxLength(500)],
  });

  protected errorDe(campo: keyof typeof this.form.controls): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const valor = this.form.getRawValue();
    this.ref.close({
      fechaEntregaEstimada: valor.fechaEntregaEstimada,
      observaciones: valor.observaciones || null,
      codigoSeguimiento: this.antesDelDespacho ? null : valor.codigoSeguimiento || null,
      costoEnvioOperador: this.antesDelDespacho ? null : valor.costoEnvioOperador,
    });
  }
}

/** Abre el drawer de edición del pedido. Emite los datos editados; si se cierra o se cancela, no emite. */
export function abrirEditarPedido(
  dialogo: DialogoService,
  pedido: PedidoDetalleDto,
): Observable<PedidoEdicionDto> {
  return dialogo
    .abrirDrawer<EditarPedido, PedidoDetalleDto, PedidoEdicionDto>(EditarPedido, {
      data: pedido,
      etiqueta: `Editar el pedido de la venta ${pedido.venta}`,
    })
    .closed.pipe(filter((dto): dto is PedidoEdicionDto => dto !== undefined));
}
