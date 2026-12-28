import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { NOMBRE_MEDIO } from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { textoDeValidacion } from '@core/http/error-catalog';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Boton,
  Campo,
  DialogoService,
  Drawer,
  InputCampo,
  OpcionSegmentado,
  Segmentado,
  Sello,
} from '@shared/ui';
import { CuotaCobroDto, CuotaPendienteDto } from '../data-access/models/ventas-mayoristas.dto';

/** Cuota a cobrar y el cliente que la adeuda. */
export interface DatosCobroCuota {
  cuota: CuotaPendienteDto;
  cliente: string;
}

/** Cobro confirmado en el drawer. */
export interface CobroDeCuota {
  cobro: CuotaCobroDto;
  abrirRecibo: boolean;
}

/** Las cuotas de un mayorista se cobran en efectivo o por transferencia. */
const MEDIOS: OpcionSegmentado[] = (['EFECTIVO', 'TRANSFERENCIA'] as const).map((valor) => ({
  valor,
  etiqueta: NOMBRE_MEDIO[valor],
}));

/**
 * Drawer del cobro de una cuota (CUU7.5). Propone el saldo de la cuota; un monto menor se registra como cobro parcial.
 * Cierra con los datos del cobro, que emite un recibo: quien lo abre llama a la API.
 */
@Component({
  selector: 'app-cobrar-cuota',
  imports: [
    ReactiveFormsModule,
    Drawer,
    Campo,
    InputCampo,
    InputImporte,
    Boton,
    Segmentado,
    Sello,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Registrar cobro">
      <form
        id="form-cobro"
        class="formulario cobro"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <dl class="datos cobro__datos">
          <div>
            <dt>Cliente</dt>
            <dd>{{ datos.cliente }}</dd>
          </div>
          <div>
            <dt>Venta</dt>
            <dd class="num">
              {{ cuota.venta }}, cuota {{ cuota.numeroCuota }} de {{ cuota.cuotasDeLaVenta }}
            </dd>
          </div>
          <div>
            <dt>Vencimiento</dt>
            <dd class="num">
              {{ cuota.fechaVencimiento | fecha }}
              @if (cuota.vencida) {
                <app-sello tono="error">Vencida</app-sello>
              }
            </dd>
          </div>
          @if (cuota.importeCobrado > 0) {
            <div>
              <dt>Cobrado antes</dt>
              <dd class="num">{{ cuota.importeCobrado | ars }} de {{ cuota.importe | ars }}</dd>
            </div>
          }
          <div>
            <dt>Saldo</dt>
            <dd class="num t-seccion">{{ cuota.saldo | ars }}</dd>
          </div>
        </dl>
        <app-campo
          etiqueta="Monto cobrado"
          prefijo="$"
          obligatorio
          ayuda="Un monto menor que el saldo se registra como cobro parcial."
          [error]="errorMonto()"
        >
          <input
            appInput="num"
            appImporte
            type="text"
            inputmode="decimal"
            autocomplete="off"
            formControlName="monto"
          />
        </app-campo>
        <div class="cobro__medio">
          <span class="t-etiqueta">Medio de pago</span>
          <app-segmentado
            etiqueta="Medio de pago"
            completo
            [opciones]="medios"
            [(valor)]="medioPago"
          />
        </div>
        <app-campo etiqueta="Referencia" ayuda="Opcional. Figura en el recibo.">
          <input
            appInput
            type="text"
            autocomplete="off"
            maxlength="100"
            formControlName="referencia"
          />
        </app-campo>
        <label class="check">
          <input type="checkbox" formControlName="abrirRecibo" />
          <span>Abrir el recibo al registrar el cobro</span>
        </label>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-cobro">Registrar cobro</button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .cobro {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }

    .cobro__datos {
      border: 1px solid var(--borde);
      border-radius: var(--r-md);
    }

    .cobro__medio {
      display: flex;
      flex-direction: column;
      gap: var(--esp-1);
    }
  `,
})
export class CobrarCuota {
  protected readonly datos = inject<DatosCobroCuota>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<CobroDeCuota>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly cuota = this.datos.cuota;
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    monto: this.fb.control<number | null>(this.cuota.saldo, [
      Validators.required,
      Validators.min(0.01),
      Validators.max(this.cuota.saldo),
      maxDecimales(2),
    ]),
    referencia: '',
    abrirRecibo: true,
  });
  protected readonly medios = MEDIOS;
  protected readonly medioPago = signal<string>('EFECTIVO');

  protected errorMonto(): string | null {
    const control = this.form.controls.monto;
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['max']) {
      return `El monto no puede superar el saldo de la cuota, de ${formatearArs(this.cuota.saldo)}.`;
    }
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    const { monto, referencia, abrirRecibo } = this.form.getRawValue();
    if (this.form.invalid || monto === null) {
      this.form.markAllAsTouched();
      return;
    }
    this.ref.close({
      cobro: {
        monto,
        medioPago: this.medioPago() as CuotaCobroDto['medioPago'],
        referencia: referencia.trim() || null,
      },
      abrirRecibo,
    });
  }
}

/** Abre el drawer y emite el cobro si se confirma. Si se cancela, no emite. */
export function abrirCobrarCuota(
  dialogo: DialogoService,
  datos: DatosCobroCuota,
): Observable<CobroDeCuota> {
  return dialogo
    .abrirDrawer<CobrarCuota, DatosCobroCuota, CobroDeCuota>(CobrarCuota, {
      data: datos,
      etiqueta: `Registrar el cobro de la cuota ${datos.cuota.numeroCuota} de la venta ${datos.cuota.venta}`,
    })
    .closed.pipe(filter((cobro): cobro is CobroDeCuota => cobro !== undefined));
}
