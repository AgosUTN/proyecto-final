import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { MetodoDevolucion, NOMBRE_METODO_DEVOLUCION } from '@core/estados/nombres';
import { formatearArs } from '@core/formatters/ars.pipe';
import { textoDeValidacion } from '@core/http/error-catalog';
import {
  Boton,
  Campo,
  DialogoService,
  Drawer,
  InputCampo,
  RenglonTotal,
  Segmentado,
  Totales,
} from '@shared/ui';
import { ReintegroDevolucionDto } from '../data-access/models/devoluciones.dto';

/** Métodos que se ofrecen para un reintegro (decisiones de implementación, DEVOLUCIÓN). */
type MetodoOfrecido = ReintegroDevolucionDto['metodoDevolucion'];
const OFRECIDOS: readonly MetodoDevolucion[] = [
  'DINERO_EFECTIVO',
  'TRANSFERENCIA_BANCARIA',
  'REINTEGRO_PROCESADOR',
];
const ofrecido = (m: MetodoDevolucion): m is MetodoOfrecido => OFRECIDOS.includes(m);

export interface DatosReintegro {
  numero: string;
  importeReembolso: number;
  importeEnvioReembolsado: number;
  /** Parte del total que cancela cuotas pendientes de la venta, desde la última. */
  importeImputadoCuotas: number;
  metodoInicial: MetodoDevolucion;
  metodos: MetodoDevolucion[];
}

/**
 * Drawer del reintegro de una devolución recibida (CUU10.3): el total cancela primero las cuotas pendientes de la venta
 * y el resto se reintegra con el método elegido. Emite la nota de crédito por el total.
 */
@Component({
  selector: 'app-procesar-devolucion',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Segmentado, Totales],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="'Procesar el reintegro de la devolución ' + datos.numero">
      <form
        id="form-reintegro"
        class="formulario reintegro"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <app-totales
          [renglones]="renglones"
          [total]="enDinero"
          etiquetaTotal="A reintegrar"
          nota="La nota de crédito se emite por el total de la devolución."
        />
        @if (aReintegrar > 0) {
          <div class="reintegro__grupo">
            <span class="t-etiqueta">Método del reintegro</span>
            <app-segmentado
              etiqueta="Método del reintegro"
              completo
              [opciones]="metodos"
              [valor]="form.controls.metodoDevolucion.value"
              (valorChange)="elegir($event)"
            />
            @if (form.controls.metodoDevolucion.value === 'REINTEGRO_PROCESADOR') {
              <p class="t-peq t-sec">
                El procesador de pagos reintegra el importe al medio con el que se cobró la venta.
              </p>
            }
          </div>
          @if (form.controls.metodoDevolucion.value !== 'REINTEGRO_PROCESADOR') {
            <app-campo
              etiqueta="Referencia del reintegro"
              ayuda="Opcional. Número de la transferencia o del comprobante de caja."
              [error]="errorReferencia()"
            >
              <input
                appInput
                type="text"
                autocomplete="off"
                maxlength="100"
                formControlName="referencia"
              />
            </app-campo>
          }
        } @else {
          <p class="t-sec">
            El total cancela cuotas pendientes de la venta: no queda importe para reintegrar en
            dinero.
          </p>
        }
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-reintegro">Procesar reintegro</button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .reintegro {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .reintegro__grupo {
      display: flex;
      flex-direction: column;
      gap: var(--esp-2);
    }
    .reintegro p {
      margin: 0;
    }
  `,
})
export class ProcesarDevolucion {
  protected readonly datos = inject<DatosReintegro>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<ReintegroDevolucionDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  private readonly total = this.datos.importeReembolso + this.datos.importeEnvioReembolsado;
  protected readonly aReintegrar =
    Math.round((this.total - this.datos.importeImputadoCuotas) * 100) / 100;
  protected readonly enDinero = formatearArs(this.aReintegrar);
  protected readonly renglones: RenglonTotal[] = [
    { etiqueta: 'Unidades devueltas', valor: formatearArs(this.datos.importeReembolso) },
    ...(this.datos.importeEnvioReembolsado > 0
      ? [{ etiqueta: 'Envío reembolsado', valor: formatearArs(this.datos.importeEnvioReembolsado) }]
      : []),
    ...(this.datos.importeImputadoCuotas > 0
      ? [
          {
            etiqueta: 'Cuotas pendientes canceladas',
            valor: formatearArs(-this.datos.importeImputadoCuotas),
          },
        ]
      : []),
  ];
  protected readonly metodos = this.datos.metodos.filter(ofrecido).map((valor) => ({
    valor,
    etiqueta: NOMBRE_METODO_DEVOLUCION[valor],
  }));
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    metodoDevolucion: this.fb.control<MetodoOfrecido>(
      ofrecido(this.datos.metodoInicial) && this.datos.metodos.includes(this.datos.metodoInicial)
        ? this.datos.metodoInicial
        : 'DINERO_EFECTIVO',
    ),
    referencia: ['', Validators.maxLength(100)],
  });

  protected elegir(valor: string): void {
    this.form.controls.metodoDevolucion.setValue(valor as MetodoOfrecido);
  }

  protected errorReferencia(): string | null {
    const control = this.form.controls.referencia;
    if (!(control.touched || this.enviado())) return null;
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { metodoDevolucion, referencia } = this.form.getRawValue();
    const procesador = metodoDevolucion === 'REINTEGRO_PROCESADOR';
    this.ref.close({
      metodoDevolucion,
      referencia: procesador ? null : referencia.trim() || null,
    });
  }
}

/** Abre el drawer del reintegro. Emite el reintegro confirmado; si se cierra o se cancela, no emite. */
export function abrirProcesarDevolucion(
  dialogo: DialogoService,
  datos: DatosReintegro,
): Observable<ReintegroDevolucionDto> {
  return dialogo
    .abrirDrawer<ProcesarDevolucion, DatosReintegro, ReintegroDevolucionDto>(ProcesarDevolucion, {
      data: datos,
      etiqueta: `Procesar el reintegro de la devolución ${datos.numero}`,
    })
    .closed.pipe(filter((dto): dto is ReintegroDevolucionDto => dto !== undefined));
}
