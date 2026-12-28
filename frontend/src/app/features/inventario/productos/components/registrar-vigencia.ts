import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { Alerta, Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { RegistroVigenciaDto } from '../data-access/models/producto-alta.dto';
import { ProductoDetalleDto } from '../data-access/models/producto-detalle.dto';

export type TipoVigencia = 'precio' | 'costo';

/** Producto y operación que resuelve quien abre el drawer: el componente no llama a la API. */
export interface DatosVigencia {
  tipo: TipoVigencia;
  producto: string;
  vigente: { valor: number; desde: string } | null;
  registrar: (registro: RegistroVigenciaDto) => Observable<ProductoDetalleDto>;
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
 * Un rechazo de la API se informa en el drawer, sin perder lo cargado. Cierra con el producto actualizado.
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
    Alerta,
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
        @if (error(); as mensaje) {
          <app-alerta
            tono="error"
            rol="alert"
            [titulo]="
              datos.tipo === 'precio' ? 'El precio no se registró.' : 'El costo no se registró.'
            "
            >{{ mensaje }}</app-alerta
          >
        }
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
        <button appBoton="primario" type="submit" form="form-vigencia" [cargando]="guardando()">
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
  protected readonly ref = inject<DialogRef<ProductoDetalleDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly hoy = hoyEnArgentina();
  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Rechazo de la API que apunta a la fecha (ya existe un registro con esa vigencia) y la fecha rechazada. */
  private readonly fechaRechazada = signal<{ fecha: string; texto: string } | null>(null);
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
    const rechazo = this.fechaRechazada();
    if (campo === 'fecha' && rechazo?.fecha === control.value) return rechazo.texto;
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.guardando()) return;
    const { valor, fecha } = this.form.getRawValue();
    this.guardando.set(true);
    this.error.set(null);
    this.fechaRechazada.set(null);
    this.datos
      .registrar({ valor: Number(valor), desde: instanteDesde(fecha) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (producto) => this.ref.close(producto),
        error: (error: unknown) => {
          this.guardando.set(false);
          const codigo = error instanceof ApiError ? error.code : '';
          const enFecha = error instanceof ApiError ? error.campos?.['desde'] : undefined;
          if (enFecha) this.fechaRechazada.set({ fecha, texto: textoDeError(enFecha) });
          else this.error.set(textoDeError(codigo));
        },
      });
  }
}

/** Abre el drawer y emite el producto con el valor ya registrado. Si se cancela, no emite. */
export function abrirRegistrarVigencia(
  dialogo: DialogoService,
  datos: DatosVigencia,
): Observable<ProductoDetalleDto> {
  return dialogo
    .abrirDrawer<RegistrarVigencia, DatosVigencia, ProductoDetalleDto>(RegistrarVigencia, {
      data: datos,
      etiqueta: datos.tipo === 'precio' ? 'Registrar precio' : 'Registrar costo',
    })
    .closed.pipe(filter((producto): producto is ProductoDetalleDto => !!producto));
}
