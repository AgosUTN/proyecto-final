import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NOMBRE_METODO_PAGO, MetodoPagoProveedor } from '@core/estados/nombres';
import { ArsPipe, formatearArs } from '@core/formatters/ars.pipe';
import { diaDeHoy } from '@core/formatters/dia';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { cantidad, cierreDeOracion } from '@core/formatters/texto';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Respuesta } from '@shared/data-access/api.types';
import { applyServerErrors } from '@shared/forms/server-errors';
import { maxDecimales } from '@shared/forms/validators/decimales';
import { Alerta, Boton, Campo, Drawer, InputCampo, RenglonTotal, Totales } from '@shared/ui';
import { importeEnDinero, saldoAplicable } from '../data-access/compromiso';
import { CompromisosApi } from '../data-access/compromisos.api';
import { CompromisoDetalleDto, MoraDto } from '../data-access/models/compromiso.dto';

const OBSERVACIONES_MAXIMAS = 1000;

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Drawer del pago de un compromiso (CUU6.3, mockup 13), por su total: la cuota más el interés hasta la fecha de pago,
 * que calcula la API. Se cubre con el saldo a favor del proveedor, con dinero o con ambos; el método y sus datos se
 * piden solo si queda una parte en dinero. Cierra con el compromiso pagado.
 */
@Component({
  selector: 'app-registrar-pago',
  imports: [
    ReactiveFormsModule,
    Drawer,
    Campo,
    InputCampo,
    InputImporte,
    Alerta,
    Boton,
    Totales,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Registrar pago">
      <form
        id="form-pago"
        class="formulario pago"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec pago__contexto">
          {{ datos.identificador }}, de {{ proveedor }} Vence el
          {{ datos.fechaVencimiento | fecha }}.
        </p>
        @if (errorAccion(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="El pago no se registró.">{{
            mensaje
          }}</app-alerta>
        }

        <app-campo
          etiqueta="Fecha de pago"
          obligatorio
          ayuda="El interés por mora se calcula hasta esta fecha."
          [error]="errorFecha()"
        >
          <input appInput type="date" [min]="emision" [max]="hoy" formControlName="fechaPago" />
        </app-campo>

        @if (datos.saldoAFavor > 0) {
          <app-campo
            etiqueta="Saldo a favor aplicado"
            prefijo="$"
            obligatorio
            [ayuda]="'Disponible: ' + (datos.saldoAFavor | ars) + '. Con 0, no se utiliza.'"
            [error]="errorSaldo()"
          >
            <button
              campo-accion
              appBoton="terciario"
              tamanio="sm"
              type="button"
              [disabled]="total() === null"
              (click)="aplicarDisponible()"
            >
              Aplicar el disponible
            </button>
            <input
              appInput="num"
              appImporte
              type="text"
              inputmode="decimal"
              autocomplete="off"
              formControlName="montoSaldoAFavor"
            />
          </app-campo>
        }

        <div aria-live="polite">
          @if (errorMora(); as mensaje) {
            <app-alerta tono="error" titulo="No fue posible calcular el interés.">
              {{ mensaje }}
              <button appBoton="terciario" tamanio="sm" type="button" (click)="mora.reload()">
                Reintentar
              </button>
            </app-alerta>
          } @else {
            <app-totales
              [renglones]="renglones()"
              etiquetaTotal="Importe en dinero"
              [total]="dinero() === null ? '—' : (dinero()! | ars)"
            />
          }
        </div>

        @if (conDinero()) {
          <app-campo etiqueta="Método de pago" obligatorio [error]="errorDe('metodoPago')">
            <select appInput formControlName="metodoPago">
              <option [ngValue]="null" disabled>Seleccionar</option>
              @for (metodo of datos.metodosPago; track metodo) {
                <option [ngValue]="metodo">{{ nombres[metodo] }}</option>
              }
            </select>
          </app-campo>
          <app-campo
            etiqueta="Número de comprobante"
            obligatorio
            ayuda="Transferencia, cheque o recibo que respalda el pago."
            [error]="errorDe('numeroComprobante')"
          >
            <input appInput maxlength="50" autocomplete="off" formControlName="numeroComprobante" />
          </app-campo>
          @if (esTransferencia()) {
            <app-campo
              etiqueta="Cuenta bancaria"
              obligatorio
              ayuda="Cuenta del proveedor que recibe la transferencia."
              [error]="errorDe('numeroCuentaBancaria')"
            >
              <input
                appInput
                maxlength="50"
                autocomplete="off"
                formControlName="numeroCuentaBancaria"
              />
            </app-campo>
          }
        }

        <app-campo
          etiqueta="Observaciones"
          ayuda="Opcional. El pago no se edita ni se anula."
          [error]="errorDe('observaciones')"
        >
          <textarea
            appInput
            rows="3"
            [attr.maxlength]="observacionesMaximas"
            formControlName="observaciones"
          ></textarea>
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button
          appBoton="primario"
          type="submit"
          form="form-pago"
          [cargando]="guardando()"
          [disabled]="total() === null"
        >
          Registrar pago
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .pago {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .pago__contexto {
      margin: 0;
    }
  `,
})
export class RegistrarPago {
  protected readonly datos = inject<CompromisoDetalleDto>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<CompromisoDetalleDto>>(DialogRef);
  private readonly api = inject(CompromisosApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly nombres = NOMBRE_METODO_PAGO;
  protected readonly observacionesMaximas = OBSERVACIONES_MAXIMAS;
  protected readonly proveedor = cierreDeOracion(this.datos.proveedor);
  protected readonly hoy = diaDeHoy();
  protected readonly emision = this.datos.facturaOrigen.fechaEmision;

  protected readonly form = this.fb.group({
    fechaPago: [this.hoy, Validators.required],
    montoSaldoAFavor: this.fb.control<number | null>(0, [
      Validators.required,
      Validators.min(0),
      maxDecimales(2),
    ]),
    metodoPago: this.fb.control<MetodoPagoProveedor | null>(
      this.datos.metodosPago.length === 1 ? this.datos.metodosPago[0]! : null,
    ),
    numeroComprobante: ['', Validators.maxLength(50)],
    numeroCuentaBancaria: ['', Validators.maxLength(50)],
    observaciones: ['', Validators.maxLength(OBSERVACIONES_MAXIMAS)],
  });
  /** Cambia con cada evento del formulario (valor, estado, errores del servidor). */
  private readonly version = toSignal(this.form.events, { initialValue: null });
  private readonly valores = computed(() => {
    this.version();
    return this.form.getRawValue();
  });

  protected readonly guardando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  // --- Fecha y mora --------------------------------------------------------------------------
  private readonly reglaFecha = computed(() => {
    const { fechaPago } = this.valores();
    if (!fechaPago) return null;
    if (fechaPago > this.hoy) return textoDeError('COMPROMISO_PAGO_FECHA_FUTURA');
    return fechaPago < this.emision ? textoDeError('COMPROMISO_PAGO_FECHA_ANTERIOR') : null;
  });
  protected readonly errorFecha = computed(() => this.reglaFecha() ?? this.errorDe('fechaPago'));
  private readonly fechaValida = computed(() =>
    this.reglaFecha() ? '' : this.valores().fechaPago,
  );
  protected readonly mora = httpResource<Respuesta<MoraDto>>(() => {
    const fecha = this.fechaValida();
    return fecha ? this.api.moraUrl(this.datos.id, fecha) : undefined;
  });
  private readonly calculo = computed(() =>
    this.mora.hasValue() && !this.mora.isLoading() ? this.mora.value().datos : null,
  );
  protected readonly errorMora = computed(() =>
    this.mora.error() ? textoDeError(codigoDe(this.mora.error())) : null,
  );
  protected readonly total = computed(() => this.calculo()?.total ?? null);

  // --- Importes ------------------------------------------------------------------------------
  private readonly reglaSaldo = computed(() => {
    const saldo = this.valores().montoSaldoAFavor ?? 0;
    const total = this.total();
    if (saldo > this.datos.saldoAFavor) {
      return `El saldo a favor disponible es ${formatearArs(this.datos.saldoAFavor)}.`;
    }
    return total !== null && saldo > total
      ? `El saldo aplicado supera el total que se paga, ${formatearArs(total)}.`
      : null;
  });
  protected readonly errorSaldo = computed(
    () => this.reglaSaldo() ?? this.errorDe('montoSaldoAFavor'),
  );
  protected readonly dinero = computed(() => {
    const total = this.total();
    return total === null || this.reglaSaldo()
      ? null
      : importeEnDinero(total, this.valores().montoSaldoAFavor ?? 0);
  });
  /** Mientras se calcula el total, los datos del método se mantienen a la vista. */
  protected readonly conDinero = computed(() => this.dinero() !== 0);
  protected readonly esTransferencia = computed(
    () => this.valores().metodoPago === 'TRANSFERENCIA',
  );
  protected readonly renglones = computed<RenglonTotal[]>(() => {
    const calculo = this.calculo();
    const saldo = this.valores().montoSaldoAFavor ?? 0;
    const atraso = calculo?.diasAtraso
      ? `Interés por ${cantidad(calculo.diasAtraso, 'día', 'días')} de mora`
      : 'Interés por mora';
    return [
      { etiqueta: 'Cuota', valor: formatearArs(this.datos.montoTotal) },
      { etiqueta: atraso, valor: calculo ? formatearArs(calculo.interesMora) : '—' },
      ...(saldo > 0 ? [{ etiqueta: 'Saldo a favor', valor: `−${formatearArs(saldo)}` }] : []),
    ];
  });

  protected aplicarDisponible(): void {
    const total = this.total();
    if (total === null) return;
    const control = this.form.controls.montoSaldoAFavor;
    control.setValue(saldoAplicable(total, this.datos.saldoAFavor));
  }

  protected errorDe(campo: keyof typeof this.form.controls): string | null {
    this.version();
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (control.errors) return textoDeValidacion(control.errors);
    return this.faltantes().has(campo) ? 'Campo obligatorio.' : null;
  }

  /** Datos del método que exige un pago con dinero. */
  private readonly faltantes = computed(() => {
    const v = this.valores();
    const faltantes = new Set<string>();
    if (!this.conDinero()) return faltantes;
    if (!v.metodoPago) faltantes.add('metodoPago');
    if (!v.numeroComprobante.trim()) faltantes.add('numeroComprobante');
    if (this.esTransferencia() && !v.numeroCuentaBancaria.trim()) {
      faltantes.add('numeroCuentaBancaria');
    }
    return faltantes;
  });

  protected confirmar(): void {
    this.enviado.set(true);
    this.errorAccion.set(null);
    this.form.markAllAsTouched();
    if (this.guardando() || this.form.invalid || this.dinero() === null) return;
    if (this.reglaFecha() || this.faltantes().size > 0) return;

    const v = this.form.getRawValue();
    const dinero = this.conDinero();
    this.guardando.set(true);
    this.api
      .pagar(this.datos.id, {
        fechaPago: v.fechaPago,
        montoSaldoAFavor: v.montoSaldoAFavor ?? 0,
        metodoPago: dinero ? v.metodoPago : null,
        numeroComprobante: dinero ? v.numeroComprobante.trim() : null,
        numeroCuentaBancaria:
          dinero && this.esTransferencia() ? v.numeroCuentaBancaria.trim() : null,
        observaciones: v.observaciones.trim() || null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (compromiso) => this.ref.close(compromiso),
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.form, error)) {
            this.errorAccion.set(textoDeError(codigoDe(error)));
          }
        },
      });
  }
}
