import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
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
import { Observable, filter, map } from 'rxjs';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { applyServerErrors } from '@shared/forms/server-errors';
import { Alerta, Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import {
  CondicionPagoAltaDto,
  CondicionPagoDetalleDto,
  CondicionPagoEdicionDto,
  CondicionPagoFilaDto,
} from '../data-access/models/condicion-pago.dto';
import {
  CUOTAS_MAXIMAS,
  DIAS_MAXIMOS,
  NOMBRE_MAXIMO,
  textoDeVencimientos,
} from '../data-access/vencimientos';

export interface DatosEditarCondicion {
  /** Condición a editar, o `null` para el alta. */
  condicion: CondicionPagoFilaDto | null;
  /** Guarda en la API. Lo provee la página, que es la que conoce la API. */
  guardar(dto: CondicionPagoAltaDto | CondicionPagoEdicionDto): Observable<CondicionPagoDetalleDto>;
}

const ENTERO = Validators.pattern(/^\d+$/);

type CampoCondicion = 'nombre' | 'cantidadCuotas' | 'diasPrimeraCuota' | 'diasEntreCuotas';

/** Valor del control si es un entero entre los límites; si no, `null`. */
function enteroEntre(valor: number | null, minimo: number, maximo: number): number | null {
  return valor !== null && Number.isInteger(valor) && valor >= minimo && valor <= maximo
    ? valor
    : null;
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/**
 * Drawer de alta y edición de una condición de pago (decisiones de implementación, CONDICION_PAGO). Con una sola cuota,
 * los días entre cuotas valen 0 y no se editan. Guarda con la función que recibe y se cierra con la condición guardada;
 * ante un error queda abierto y lo muestra en el campo o en un aviso.
 */
@Component({
  selector: 'app-editar-condicion',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Alerta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="edicion ? 'Editar condición de pago' : 'Nueva condición de pago'">
      <form
        id="form-condicion"
        class="formulario condicion"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        @if (errorAccion(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="La condición no se guardó.">{{
            mensaje
          }}</app-alerta>
        }

        <app-campo etiqueta="Nombre" obligatorio [error]="error('nombre')">
          <input
            appInput
            type="text"
            autocomplete="off"
            [maxlength]="nombreMaximo"
            formControlName="nombre"
          />
        </app-campo>

        <app-campo
          etiqueta="Cantidad de cuotas"
          obligatorio
          ayuda="De 1 a 36."
          [error]="error('cantidadCuotas')"
        >
          <input
            appInput="num"
            type="number"
            inputmode="numeric"
            min="1"
            [max]="cuotasMaximas"
            step="1"
            formControlName="cantidadCuotas"
          />
        </app-campo>

        <app-campo
          etiqueta="Días hasta la primera cuota"
          sufijo="días"
          obligatorio
          ayuda="Desde la emisión de la factura. Con 0, vence el mismo día."
          [error]="error('diasPrimeraCuota')"
        >
          <input
            appInput="num"
            type="number"
            inputmode="numeric"
            min="0"
            [max]="diasMaximos"
            step="1"
            formControlName="diasPrimeraCuota"
          />
        </app-campo>

        <app-campo
          etiqueta="Días entre cuotas"
          sufijo="días"
          [obligatorio]="variasCuotas()"
          [ayuda]="variasCuotas() ? 'De 1 a 365.' : 'Con una sola cuota no corresponde.'"
          [error]="error('diasEntreCuotas')"
        >
          <input
            appInput="num"
            type="number"
            inputmode="numeric"
            min="1"
            [max]="diasMaximos"
            step="1"
            formControlName="diasEntreCuotas"
          />
        </app-campo>

        <app-alerta tono="info" titulo="Vencimientos" rol="status">{{
          vencimientos() ?? 'Completar las cuotas y los días para ver los vencimientos.'
        }}</app-alerta>

        @if (edicion) {
          <label class="check">
            <input type="checkbox" formControlName="activo" />
            <span>
              Activa
              <span class="check__detalle"
                >Una condición inactiva no se elige en órdenes nuevas, facturas sin orden ni como
                habitual de un proveedor.</span
              >
            </span>
          </label>
          <p class="t-sec condicion__nota">
            Los cambios no afectan a las órdenes emitidas ni a las facturas registradas: conservan
            los valores que copiaron.
          </p>
        }
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-condicion" [cargando]="guardando()">
          {{ edicion ? 'Guardar cambios' : 'Crear condición' }}
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .condicion {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .condicion__nota {
      margin: 0;
    }
  `,
})
export class EditarCondicion {
  protected readonly datos = inject<DatosEditarCondicion>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<CondicionPagoDetalleDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly edicion = this.datos.condicion !== null;
  protected readonly nombreMaximo = NOMBRE_MAXIMO;
  protected readonly cuotasMaximas = CUOTAS_MAXIMAS;
  protected readonly diasMaximos = DIAS_MAXIMOS;

  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly form = this.fb.group({
    nombre: [
      this.datos.condicion?.nombre ?? '',
      [Validators.required, Validators.maxLength(NOMBRE_MAXIMO)],
    ],
    cantidadCuotas: this.fb.control<number | null>(this.datos.condicion?.cantidadCuotas ?? 1, [
      Validators.required,
      Validators.min(1),
      Validators.max(CUOTAS_MAXIMAS),
      ENTERO,
    ]),
    diasPrimeraCuota: this.fb.control<number | null>(this.datos.condicion?.diasPrimeraCuota ?? 0, [
      Validators.required,
      Validators.min(0),
      Validators.max(DIAS_MAXIMOS),
      ENTERO,
    ]),
    diasEntreCuotas: this.fb.control<number | null>(this.datos.condicion?.diasEntreCuotas ?? 0, [
      Validators.required,
      Validators.min(1),
      Validators.max(DIAS_MAXIMOS),
      ENTERO,
    ]),
    activo: [this.datos.condicion?.activo ?? true],
  });

  private readonly valores = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  /** Con una sola cuota, los días entre cuotas no se editan (decisiones de implementación, CONDICION_PAGO). */
  protected readonly variasCuotas = computed(() => (this.valores().cantidadCuotas ?? 1) > 1);

  /** Vista previa de los vencimientos, con el mismo texto que la columna del listado. */
  protected readonly vencimientos = computed(() => {
    const v = this.valores();
    const cantidadCuotas = enteroEntre(v.cantidadCuotas, 1, CUOTAS_MAXIMAS);
    const diasPrimeraCuota = enteroEntre(v.diasPrimeraCuota, 0, DIAS_MAXIMOS);
    if (cantidadCuotas === null || diasPrimeraCuota === null) return null;
    const diasEntreCuotas =
      cantidadCuotas === 1 ? 0 : enteroEntre(v.diasEntreCuotas, 1, DIAS_MAXIMOS);
    if (diasEntreCuotas === null) return null;
    return textoDeVencimientos({ cantidadCuotas, diasPrimeraCuota, diasEntreCuotas });
  });

  constructor() {
    this.aplicarCuotas(this.form.controls.cantidadCuotas.value);
    this.form.controls.cantidadCuotas.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((cuotas) => this.aplicarCuotas(cuotas));
  }

  protected error(campo: CampoCondicion): string | null {
    const control = this.form.controls[campo];
    if (control.disabled || !(control.touched || this.enviado())) return null;
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.errorAccion.set(null);
    const { activo, ...valores } = this.form.getRawValue();
    // Los validadores garantizan los campos obligatorios
    const alta: CondicionPagoAltaDto = {
      nombre: valores.nombre,
      cantidadCuotas: valores.cantidadCuotas as number,
      diasPrimeraCuota: valores.diasPrimeraCuota as number,
      diasEntreCuotas: valores.diasEntreCuotas as number,
    };
    this.datos
      .guardar(this.edicion ? { ...alta, activo } : alta)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (condicion) => this.ref.close(condicion),
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.form, error))
            this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  /** Una cuota: días entre cuotas en 0 y deshabilitados. Al pasar a varias, se habilitan vacíos. */
  private aplicarCuotas(cuotas: number | null): void {
    const control = this.form.controls.diasEntreCuotas;
    if (cuotas === 1) {
      if (control.enabled || control.value !== 0) {
        control.setValue(0, { emitEvent: false });
        control.disable();
      }
    } else if (cuotas !== null && cuotas > 1 && control.disabled) {
      control.setValue(null, { emitEvent: false });
      control.enable();
    }
  }
}

/** Abre el drawer de alta (`condicion` nula) o de edición. Emite la condición guardada; si se cancela, no emite. */
export function abrirEditarCondicion(
  dialogo: DialogoService,
  datos: DatosEditarCondicion,
): Observable<CondicionPagoDetalleDto> {
  return dialogo
    .abrirDrawer<EditarCondicion, DatosEditarCondicion, CondicionPagoDetalleDto>(EditarCondicion, {
      data: datos,
      etiqueta: datos.condicion
        ? `Editar la condición de pago ${datos.condicion.nombre}`
        : 'Nueva condición de pago',
    })
    .closed.pipe(filter((c): c is CondicionPagoDetalleDto => c !== undefined));
}
