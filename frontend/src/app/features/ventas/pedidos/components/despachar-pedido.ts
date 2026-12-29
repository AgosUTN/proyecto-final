import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { NOMBRE_OPERADOR, OperadorLogistico } from '@core/estados/nombres';
import { InputImporte } from '@core/formatters/importe.directive';
import { textoDeValidacion } from '@core/http/error-catalog';
import { maxDecimales } from '@shared/forms/validators/decimales';
import { Alerta, Boton, Campo, DialogoService, Drawer, InputCampo, Segmentado } from '@shared/ui';
import { DespachoDto } from '../data-access/models/pedidos.dto';

const MONTO_MAXIMO = 9_999_999_999.99;

export interface DatosDespacho {
  venta: string;
  bultos: number;
  /** Número de la compra en Tiendanube, si el pedido es de la tienda online: el despacho se le informa. */
  compraTienda?: string | null;
}

/**
 * Drawer del despacho de un pedido preparado (RNS-ENV-13): exige confirmar la verificación física de la mercadería y
 * el operador logístico; el código de seguimiento y el costo del operador se informan si ya se conocen.
 */
@Component({
  selector: 'app-despachar-pedido',
  imports: [
    ReactiveFormsModule,
    Drawer,
    Campo,
    InputCampo,
    InputImporte,
    Boton,
    Segmentado,
    Alerta,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="'Despachar el pedido de la venta ' + datos.venta">
      <form
        id="form-despacho"
        class="formulario despacho"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <div class="despacho__grupo">
          <span class="t-etiqueta">Operador logístico</span>
          <app-segmentado
            etiqueta="Operador logístico"
            completo
            [opciones]="operadores"
            [valor]="form.controls.operadorLogistico.value"
            (valorChange)="elegirOperador($event)"
          />
        </div>
        <app-campo
          etiqueta="Código de seguimiento"
          [ayuda]="
            datos.compraTienda
              ? 'Opcional. Se informa también a la tienda online.'
              : 'Opcional. Se registra también después del despacho.'
          "
          [error]="errorDe('codigoSeguimiento')"
        >
          <input appInput type="text" autocomplete="off" formControlName="codigoSeguimiento" />
        </app-campo>
        <app-campo
          etiqueta="Costo del operador"
          prefijo="$"
          ayuda="Opcional e informativo: no modifica los importes de la venta."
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
        <label class="check">
          <input type="checkbox" formControlName="verificado" />
          <span
            >Mercadería verificada físicamente contra las líneas de la venta, en
            {{ datos.bultos === 1 ? '1 bulto' : datos.bultos + ' bultos' }}.</span
          >
        </label>
        <p class="t-peq t-sec">
          Ante una diferencia con las líneas, cancelar el despacho y registrar el ajuste de stock
          desde la línea del pedido.
        </p>
        @if (datos.compraTienda) {
          <app-alerta tono="info" titulo="Se informa a la tienda online.">
            Tiendanube marca la compra n.º {{ datos.compraTienda }} como enviada, con el código de
            seguimiento, y avisa al comprador.
          </app-alerta>
        }
        @if (enviado() && form.controls.verificado.invalid) {
          <p class="t-peq despacho__error" role="alert">
            El despacho requiere confirmar la verificación física de la mercadería.
          </p>
        }
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-despacho">Despachar pedido</button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .despacho {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .despacho__grupo {
      display: flex;
      flex-direction: column;
      gap: var(--esp-2);
    }
    .despacho__error {
      margin: 0;
      color: var(--error);
    }
  `,
})
export class DespacharPedido {
  protected readonly datos = inject<DatosDespacho>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<DespachoDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly operadores = (
    Object.entries(NOMBRE_OPERADOR) as [OperadorLogistico, string][]
  ).map(([valor, etiqueta]) => ({ valor, etiqueta }));
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    operadorLogistico: this.fb.control<OperadorLogistico>('PROPIO'),
    codigoSeguimiento: ['', Validators.maxLength(100)],
    costoEnvioOperador: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(MONTO_MAXIMO),
      maxDecimales(2),
    ]),
    verificado: [false, Validators.requiredTrue],
  });

  protected elegirOperador(valor: string): void {
    this.form.controls.operadorLogistico.setValue(valor as OperadorLogistico);
  }

  protected errorDe(campo: 'codigoSeguimiento' | 'costoEnvioOperador'): string | null {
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
    const { operadorLogistico, codigoSeguimiento, costoEnvioOperador } = this.form.getRawValue();
    this.ref.close({
      operadorLogistico,
      codigoSeguimiento: codigoSeguimiento || null,
      costoEnvioOperador,
    });
  }
}

/** Abre el drawer del despacho. Emite los datos confirmados; si se cierra o se cancela, no emite. */
export function abrirDespacharPedido(
  dialogo: DialogoService,
  datos: DatosDespacho,
): Observable<DespachoDto> {
  return dialogo
    .abrirDrawer<DespacharPedido, DatosDespacho, DespachoDto>(DespacharPedido, {
      data: datos,
      etiqueta: `Despachar el pedido de la venta ${datos.venta}`,
    })
    .closed.pipe(filter((dto): dto is DespachoDto => dto !== undefined));
}
