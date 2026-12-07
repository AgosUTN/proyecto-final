import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { RegistroVigenciaDto } from '../data-access/models/producto-alta.dto';

export type TipoVigencia = 'precio' | 'costo';

interface DatosVigencia {
  tipo: TipoVigencia;
  producto: string;
  vigente: { valor: number; desde: string } | null;
}

/** Fecha de hoy en Argentina, `AAAA-MM-DD`, para el valor por defecto del campo. */
function hoyEnArgentina(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(
    new Date(),
  );
}

/** Hasta dos decimales, igual que acepta el backend. */
const DOS_DECIMALES = /^\d+(\.\d{1,2})?$/;

/**
 * Instante desde el que rige: hoy, el momento del registro; otra fecha, el inicio de ese día en Argentina. Las fechas
 * viajan en ISO 8601 con zona horaria.
 */
function instanteDesde(fecha: string): string {
  return fecha === hoyEnArgentina() ? new Date().toISOString() : `${fecha}T00:00:00-03:00`;
}

/**
 * Drawer para registrar un precio o un costo con su fecha de vigencia (CUU9.2, RNS-STK-15/18). El historial se conserva.
 * Cierra con el registro; quien lo abre llama a la API.
 */
@Component({
  selector: 'app-registrar-vigencia',
  imports: [
    ReactiveFormsModule,
    Drawer,
    Campo,
    InputCampo,
    InputImporte,
    Boton,
    ArsPipe,
    FechaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="datos.tipo === 'precio' ? 'Registrar precio' : 'Registrar costo'">
      <form
        id="form-vigencia"
        class="formulario vigencia"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          {{ datos.tipo === 'precio' ? 'Nuevo precio de venta' : 'Nuevo costo' }} de «{{
            datos.producto
          }}».
          @if (datos.vigente; as v) {
            El vigente es {{ v.valor | ars }} desde el {{ v.desde | fecha }}.
          }
          El valor anterior se conserva en el historial.
        </p>
        <app-campo
          [etiqueta]="datos.tipo === 'precio' ? 'Precio de venta' : 'Costo'"
          obligatorio
          prefijo="$"
          [error]="errorDe('valor')"
        >
          <input
            appInput="num"
            appImporte
            type="text"
            inputmode="decimal"
            autocomplete="off"
            formControlName="valor"
          />
        </app-campo>
        <app-campo
          etiqueta="Vigente desde"
          obligatorio
          ayuda="Con la fecha de hoy rige de inmediato. Una fecha pasada registra un valor ya utilizado; una futura lo programa."
          [error]="errorDe('fecha')"
        >
          <input appInput type="date" formControlName="fecha" />
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-vigencia">
          {{ datos.tipo === 'precio' ? 'Registrar precio' : 'Registrar costo' }}
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .vigencia {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
  `,
})
export class RegistrarVigencia {
  protected readonly datos = inject<DatosVigencia>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<RegistroVigenciaDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly hoy = hoyEnArgentina();
  protected readonly enviado = signal(false);
  protected readonly form = this.fb.group({
    valor: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0.01),
      Validators.pattern(DOS_DECIMALES),
    ]),
    fecha: [this.hoy, Validators.required],
  });

  protected errorDe(campo: 'valor' | 'fecha'): string | null {
    const control = this.form.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (campo === 'valor' && control.errors?.['pattern']) return 'Hasta dos decimales.';
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { valor, fecha } = this.form.getRawValue();
    this.ref.close({ valor: Number(valor), desde: instanteDesde(fecha) });
  }
}

/** Abre el drawer y emite el registro si se confirma. Si se cancela, no emite. */
export function abrirRegistrarVigencia(
  dialogo: DialogoService,
  datos: DatosVigencia,
): Observable<RegistroVigenciaDto> {
  return dialogo
    .abrirDrawer<RegistrarVigencia, DatosVigencia, RegistroVigenciaDto>(RegistrarVigencia, {
      data: datos,
      etiqueta: datos.tipo === 'precio' ? 'Registrar precio' : 'Registrar costo',
    })
    .closed.pipe(filter((registro): registro is RegistroVigenciaDto => !!registro));
}
