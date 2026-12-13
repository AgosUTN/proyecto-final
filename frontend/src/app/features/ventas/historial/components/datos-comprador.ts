import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { filter } from 'rxjs';
import { CondicionIva, NOMBRE_CONDICION_IVA } from '@core/estados/nombres';
import { textoDeError } from '@core/http/error-catalog';
import {
  COMPRADOR_SIN_DATOS,
  ErroresComprador,
  Receptor,
  campoConError,
  compradorDe,
  condicionExigeCuit,
  condicionExigeDomicilio,
  erroresDeReceptor,
  identificacionesDe,
  receptorDe,
  validarComprador,
} from '@core/ventas/receptor';
import { verificadorCuitValido } from '@shared/forms/validators/cuit';
import { Campo, InputCampo, Panel } from '@shared/ui';

/**
 * Comprador de una venta que se edita o de una compra de la tienda que se registra, con sus cuatro datos en una fila.
 * Quien lo usa pide el dato con `valor()` y lo controla con `validar()`.
 */
@Component({
  selector: 'app-datos-comprador',
  imports: [ReactiveFormsModule, Panel, Campo, InputCampo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-panel titulo="Comprador">
      <form class="formulario comprador" [formGroup]="form">
        <app-campo etiqueta="Condición frente al IVA">
          <select appInput formControlName="condicionIva">
            @for (opcion of condiciones; track opcion[0]) {
              <option [value]="opcion[0]">{{ opcion[1] }}</option>
            }
          </select>
        </app-campo>
        <app-campo
          etiqueta="Identificación"
          [ayuda]="ayuda()"
          [error]="errores().identificacion ?? null"
        >
          <select appInput formControlName="identificacion">
            @for (opcion of identificaciones(); track opcion[0]) {
              <option [value]="opcion[0]">{{ opcion[1] }}</option>
            }
          </select>
        </app-campo>
        @if (!sinIdentificar()) {
          <app-campo etiqueta="Número" obligatorio [error]="errores().numero ?? null">
            <input appInput="num" formControlName="numero" autocomplete="off" maxlength="20" />
          </app-campo>
        }
        <app-campo
          [etiqueta]="exigeCuit() ? 'Razón social' : 'Nombre o razón social'"
          [obligatorio]="exigeCuit()"
          [error]="errores().razonSocial ?? null"
        >
          <input appInput formControlName="razonSocial" autocomplete="off" maxlength="150" />
        </app-campo>
        @if (exigeDomicilio()) {
          <app-campo
            class="comprador__domicilio"
            etiqueta="Domicilio comercial"
            obligatorio
            [error]="errores().domicilio ?? null"
          >
            <input appInput formControlName="domicilio" autocomplete="off" maxlength="200" />
          </app-campo>
        }
      </form>
    </app-panel>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .comprador {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: var(--esp-3) var(--esp-4);
      align-items: start;
    }

    .comprador__domicilio {
      grid-column: 1 / -1;
    }
  `,
})
export class DatosDelComprador implements OnInit {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Comprador registrado, o `null` si la venta no tiene sus datos. */
  readonly inicial = input.required<Receptor | null>();
  /** El importe exige identificar al comprador con su CUIT o su documento. */
  readonly requiereIdentificacion = input(false);
  /** Aclaración sobre el documento, por ejemplo el que informó Tiendanube. */
  readonly ayuda = input<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group(COMPRADOR_SIN_DATOS);
  private readonly datos = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  protected readonly condiciones = Object.entries(NOMBRE_CONDICION_IVA) as [CondicionIva, string][];
  protected readonly exigeCuit = computed(() => condicionExigeCuit(this.datos().condicionIva));
  protected readonly exigeDomicilio = computed(() =>
    condicionExigeDomicilio(this.datos().condicionIva),
  );
  protected readonly identificaciones = computed(() =>
    identificacionesDe(this.datos().condicionIva),
  );
  protected readonly sinIdentificar = computed(() => this.datos().identificacion === 'NINGUNA');
  protected readonly errores = signal<ErroresComprador>({});
  /** Cantidad de datos por corregir, para la pestaña del comprador en teléfono. */
  readonly conErrores = computed(() => Object.values(this.errores()).filter(Boolean).length);

  constructor() {
    // La factura A va con CUIT: al elegir una condición que la lleva, la identificación pasa a ser el CUIT
    this.form.controls.condicionIva.valueChanges
      .pipe(filter(condicionExigeCuit), takeUntilDestroyed())
      .subscribe(() => this.form.controls.identificacion.setValue('CUIT'));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.errores.set({}));
  }

  ngOnInit(): void {
    const inicial = this.inicial();
    if (inicial) this.form.reset(compradorDe(inicial));
  }

  valor(): Receptor | null {
    return receptorDe(this.form.getRawValue());
  }

  /** Controla los datos y marca los que tienen un error. Los mismos controles los repite la API. */
  validar(): boolean {
    return !this.marcar(
      validarComprador(this.form.getRawValue(), {
        requiereIdentificacion: this.requiereIdentificacion(),
        textoSinIdentificar: textoDeError('VENTA_RECEPTOR_SIN_IDENTIFICAR'),
        cuitValido: verificadorCuitValido,
      }),
    );
  }

  /** Ubica en sus campos los errores que informó la API. Devuelve si había alguno. */
  mostrarErrores(campos: Record<string, string> | undefined): boolean {
    return this.marcar(erroresDeReceptor(campos));
  }

  enfocarError(): void {
    const campo = campoConError(this.errores());
    if (!campo) return;
    this.elemento.nativeElement.querySelector<HTMLElement>(`[formcontrolname="${campo}"]`)?.focus();
  }

  private marcar(errores: ErroresComprador): boolean {
    this.errores.set(errores);
    return Object.keys(errores).length > 0;
  }
}
