import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { NgTemplateOutlet } from '@angular/common';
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
import { textoDias } from '@shared/forms/lectura';
import { applyServerErrors } from '@shared/forms/server-errors';
import { Alerta, Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import {
  CondicionPagoAltaDto,
  CondicionPagoDetalleDto,
  CondicionPagoEdicionDto,
  CondicionPagoFilaDto,
} from '../data-access/models/condicion-pago.dto';
import { textoDeVencimientos } from '@shared/data-access/vencimientos';
import { CUOTAS_MAXIMAS, DIAS_MAXIMOS, NOMBRE_MAXIMO } from '../data-access/limites-condicion';

export interface DatosEditarCondicion {
  /** Condición a editar, o `null` para el alta. */
  condicion: CondicionPagoFilaDto | null;
  /** Guarda en la API. Lo provee la página, que es la que conoce la API. Sin él, el formulario no se edita. */
  guardar?(
    dto: CondicionPagoAltaDto | CondicionPagoEdicionDto,
  ): Observable<CondicionPagoDetalleDto>;
  /** Abre en solo lectura («Ver»): con «Cerrar» y, si `puedeEditar`, «Editar», que pasa el mismo drawer a edición. */
  lectura?: boolean;
  puedeEditar?: boolean;
  /** Solo el formulario, sin el drawer: la ficha de la condición dentro del modal de «Ver». */
  incrustado?: boolean;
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
 * ante un error queda abierto y lo muestra en el campo o en un aviso. Desde «Ver» abre en solo lectura y, `incrustado`,
 * es el formulario de la ficha de la condición (design-system.md, «Ver y solo lectura»).
 */
@Component({
  selector: 'app-editar-condicion',
  imports: [NgTemplateOutlet, ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Alerta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #cuerpo>
      <form
        id="form-condicion"
        class="formulario condicion"
        [class.formulario--lectura]="lectura()"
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
          [valorLectura]="lectura() ? textoCuotas() : null"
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
          [valorLectura]="lectura() ? textoDias(valores().diasPrimeraCuota) : null"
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
          [valorLectura]="
            lectura()
              ? variasCuotas()
                ? textoDias(valores().diasEntreCuotas)
                : 'No corresponde'
              : null
          "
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
          @if (!lectura()) {
            <p class="t-sec condicion__nota">
              Los cambios no afectan a las órdenes emitidas ni a las facturas registradas: conservan
              los valores que copiaron.
            </p>
          }
        }
      </form>
    </ng-template>

    @if (datos.incrustado) {
      <ng-container [ngTemplateOutlet]="cuerpo" />
    } @else {
      <app-drawer [titulo]="titulo()">
        <ng-container [ngTemplateOutlet]="cuerpo" />
        <ng-container drawer-pie>
          @if (lectura()) {
            <button appBoton="terciario" type="button" (click)="ref?.close()">Cerrar</button>
            @if (puedeEditar) {
              <button appBoton="primario" type="button" (click)="editar()">Editar</button>
            }
          } @else {
            <button appBoton="terciario" type="button" (click)="ref?.close()">Cancelar</button>
            <button
              appBoton="primario"
              type="submit"
              form="form-condicion"
              [cargando]="guardando()"
            >
              {{ edicion ? 'Guardar cambios' : 'Crear condición' }}
            </button>
          }
        </ng-container>
      </app-drawer>
    }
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
  protected readonly ref = inject<DialogRef<CondicionPagoDetalleDto>>(DialogRef, {
    optional: true,
  });
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly edicion = this.datos.condicion !== null;
  protected readonly puedeEditar = (this.datos.puedeEditar ?? false) && !!this.datos.guardar;
  protected readonly lectura = signal(this.datos.lectura ?? false);
  protected readonly textoDias = textoDias;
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

  protected readonly valores = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  /** Con una sola cuota, los días entre cuotas no se editan (decisiones de implementación, CONDICION_PAGO). */
  protected readonly variasCuotas = computed(() => (this.valores().cantidadCuotas ?? 1) > 1);

  protected readonly titulo = computed(() => {
    if (this.lectura()) return this.datos.condicion?.nombre ?? 'Condición de pago';
    return this.edicion ? 'Editar condición de pago' : 'Nueva condición de pago';
  });

  protected readonly textoCuotas = computed(() => {
    const cuotas = this.valores().cantidadCuotas;
    if (cuotas === null) return '';
    return cuotas === 1 ? '1 cuota' : `${cuotas} cuotas`;
  });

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
    if (this.lectura()) this.form.disable({ emitEvent: false });
  }

  /** Pasa de la vista en solo lectura a la edición, en el mismo drawer. */
  protected editar(): void {
    this.lectura.set(false);
    this.form.enable({ emitEvent: false });
    this.aplicarCuotas(this.form.controls.cantidadCuotas.value, true);
  }

  protected error(campo: CampoCondicion): string | null {
    const control = this.form.controls[campo];
    if (control.disabled || !(control.touched || this.enviado())) return null;
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    const guardar = this.datos.guardar;
    if (this.lectura() || !guardar) return;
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
    guardar(this.edicion ? { ...alta, activo } : alta)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (condicion) => this.ref?.close(condicion),
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.form, error))
            this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  /**
   * Una cuota: días entre cuotas en 0 y deshabilitados. Al pasar a varias, se habilitan vacíos. Con `forzar` (al pasar
   * de la lectura a la edición) vuelve a deshabilitarlos aunque ya valgan 0.
   */
  private aplicarCuotas(cuotas: number | null, forzar = false): void {
    const control = this.form.controls.diasEntreCuotas;
    if (cuotas === 1) {
      if (forzar || control.enabled || control.value !== 0) {
        control.setValue(0, { emitEvent: false });
        control.disable();
      }
    } else if (cuotas !== null && cuotas > 1 && control.disabled) {
      control.setValue(null, { emitEvent: false });
      control.enable();
    }
  }
}

/**
 * Abre el drawer de alta (`condicion` nula), de edición o, con `lectura`, de solo lectura («Ver»). Emite la condición
 * guardada; si se cierra o se cancela, no emite.
 */
export function abrirEditarCondicion(
  dialogo: DialogoService,
  datos: DatosEditarCondicion,
): Observable<CondicionPagoDetalleDto> {
  const nombre = datos.condicion?.nombre;
  return dialogo
    .abrirDrawer<EditarCondicion, DatosEditarCondicion, CondicionPagoDetalleDto>(EditarCondicion, {
      data: datos,
      etiqueta: !nombre
        ? 'Nueva condición de pago'
        : datos.lectura
          ? `Condición de pago ${nombre}`
          : `Editar la condición de pago ${nombre}`,
    })
    .closed.pipe(filter((c): c is CondicionPagoDetalleDto => c !== undefined));
}
