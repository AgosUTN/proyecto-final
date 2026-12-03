import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { textoDeValidacion } from '@core/http/error-catalog';
import { Boton, Campo, DialogoService, Drawer, InputCampo, Segmentado } from '@shared/ui';
import {
  ModoAjuste,
  TipoAjuste,
  cantidadConSigno,
  diferenciaDeAjuste,
} from '../data-access/movimientos';
import { AjusteStockDto } from '../data-access/models/stock.dto';

export interface DatosAjuste {
  producto: string;
  codigoSku: string;
  disponible: number;
}

const OPCIONES_TIPO = [
  { valor: 'AJUSTE_INVENTARIO', etiqueta: 'Ajuste de inventario' },
  { valor: 'PERDIDA', etiqueta: 'Pérdida' },
];

const OPCIONES_MODO = [
  { valor: 'DIFERENCIA', etiqueta: 'Diferencia' },
  { valor: 'CONTEO', etiqueta: 'Cantidad contada' },
];

function unidades(cantidad: number): string {
  return cantidad === 1 ? '1 unidad' : `${cantidad.toLocaleString('es-AR')} unidades`;
}

/**
 * Drawer del ajuste manual de stock (CUU9.5, mockups 13 y 14): ajuste de inventario por diferencia o por cantidad
 * contada, o pérdida, siempre con motivo (RNS-MOV-03). Muestra el stock resultante antes de confirmar y no permite
 * dejarlo negativo (RNS-MOV-02). Cierra con el ajuste; quien lo abre llama a la API.
 */
@Component({
  selector: 'app-ajustar-stock',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, Boton, Segmentado],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer titulo="Ajustar stock">
      <form id="form-ajuste" class="formulario ajuste" [formGroup]="form" (ngSubmit)="confirmar()" novalidate>
        <p class="t-sec ajuste__contexto">
          {{ datos.producto }}, SKU {{ datos.codigoSku }}. Disponible: {{ disponibleTexto }}.
        </p>

        <div class="ajuste__grupo">
          <span class="campo__etiqueta" aria-hidden="true">Tipo de movimiento</span>
          <app-segmentado etiqueta="Tipo de movimiento" [opciones]="opcionesTipo" [(valor)]="tipo" />
        </div>

        @if (tipo() === 'AJUSTE_INVENTARIO') {
          <div class="ajuste__grupo">
            <span class="campo__etiqueta" aria-hidden="true">Forma de carga</span>
            <app-segmentado etiqueta="Forma de carga" [opciones]="opcionesModo" [(valor)]="modo" />
          </div>
        }

        <app-campo [etiqueta]="etiquetaCantidad()" obligatorio [ayuda]="ayudaCantidad()" [error]="errorCantidad()">
          <input
            appInput="num"
            type="number"
            inputmode="numeric"
            step="1"
            formControlName="cantidad"
            [attr.min]="tipo() === 'PERDIDA' ? 1 : modo() === 'CONTEO' ? 0 : null"
          />
        </app-campo>

        <div class="ajuste__resultado" aria-live="polite">
          <div>
            <span>Registrado</span>
            <strong class="num">{{ datos.disponible }}</strong>
          </div>
          <div>
            <span>Diferencia</span>
            <strong class="num">{{ diferencia() === null ? '—' : diferenciaTexto() }}</strong>
          </div>
          <div>
            <span>Resultante</span>
            <strong class="num" [class.ajuste__negativo]="(resultante() ?? 0) < 0">
              {{ resultante() === null ? '—' : resultanteTexto() }}
            </strong>
          </div>
        </div>

        <app-campo
          etiqueta="Motivo"
          obligatorio
          ayuda="Queda registrado en el historial de movimientos junto con el usuario."
          [error]="errorMotivo()"
        >
          <textarea appInput rows="3" maxlength="255" formControlName="motivo"></textarea>
        </app-campo>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-ajuste" [disabled]="bloqueado()">
          Registrar ajuste
        </button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .ajuste {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .ajuste__contexto {
      margin: 0;
    }
    .ajuste__grupo {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ajuste__resultado {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: var(--esp-3);
      padding: var(--esp-3) var(--esp-4);
      border: 1px solid var(--borde);
      border-radius: var(--r-sm);
      background: var(--arena);

      div {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      span {
        font: var(--t-peq);
        color: var(--carbon-600);
      }
      strong {
        font: 500 20px/26px var(--f-ui);
      }
    }
    .ajuste__negativo {
      color: var(--error);
    }
  `,
})
export class AjustarStock {
  protected readonly datos = inject<DatosAjuste>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<AjusteStockDto>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly opcionesTipo = OPCIONES_TIPO;
  protected readonly opcionesModo = OPCIONES_MODO;
  protected readonly disponibleTexto = unidades(this.datos.disponible);

  protected readonly tipo = signal<string>('AJUSTE_INVENTARIO');
  protected readonly modo = signal<string>('DIFERENCIA');
  protected readonly enviado = signal(false);

  protected readonly form = this.fb.group({
    cantidad: this.fb.control<number | null>(null, Validators.required),
    motivo: ['', [Validators.required, Validators.maxLength(255)]],
  });

  private readonly cantidad = toSignal(this.form.controls.cantidad.valueChanges, {
    initialValue: null,
  });
  private readonly estadoMotivo = toSignal(this.form.controls.motivo.statusChanges, {
    initialValue: this.form.controls.motivo.status,
  });

  private readonly tipoAjuste = computed(() => this.tipo() as TipoAjuste);
  /** La pérdida siempre se carga como unidades perdidas. */
  private readonly modoAjuste = computed<ModoAjuste>(() =>
    this.tipo() === 'PERDIDA' ? 'DIFERENCIA' : (this.modo() as ModoAjuste),
  );

  /** Cantidad ingresada, si es un entero. */
  private readonly entero = computed(() => {
    const valor = this.cantidad();
    return valor !== null && Number.isInteger(valor) ? valor : null;
  });

  protected readonly diferencia = computed(() => {
    const valor = this.entero();
    return valor === null
      ? null
      : diferenciaDeAjuste(this.tipoAjuste(), this.modoAjuste(), valor, this.datos.disponible);
  });
  protected readonly resultante = computed(() => {
    const diferencia = this.diferencia();
    return diferencia === null ? null : this.datos.disponible + diferencia;
  });
  protected readonly diferenciaTexto = computed(() => cantidadConSigno(this.diferencia() ?? 0));
  protected readonly resultanteTexto = computed(() =>
    (this.resultante() ?? 0) < 0
      ? cantidadConSigno(this.resultante() ?? 0)
      : String(this.resultante()),
  );

  protected readonly etiquetaCantidad = computed(() => {
    if (this.tipo() === 'PERDIDA') return 'Unidades perdidas';
    return this.modoAjuste() === 'CONTEO' ? 'Cantidad contada' : 'Cantidad a sumar o restar';
  });
  protected readonly ayudaCantidad = computed(() => {
    if (this.tipo() === 'PERDIDA') {
      return 'Unidades rotas, vencidas o extraviadas. Se descuentan del stock disponible.';
    }
    return this.modoAjuste() === 'CONTEO'
      ? 'Unidades contadas en el depósito. El sistema calcula la diferencia con el stock registrado.'
      : 'Un número positivo suma unidades y uno negativo las resta.';
  });

  /** Regla de la cantidad que impide registrar el ajuste, aunque el campo todavía no se haya tocado. */
  private readonly reglaCantidad = computed<string | null>(() => {
    const valor = this.cantidad();
    if (valor === null) return null;
    if (!Number.isInteger(valor)) return 'Debe ser un número entero.';
    const disponible = this.datos.disponible;
    if (this.tipo() === 'PERDIDA') {
      if (valor < 1) return 'Debe ser al menos 1 unidad.';
      if (valor > disponible) {
        return disponible === 0
          ? 'La variante no tiene unidades disponibles.'
          : `La cantidad supera ${disponible === 1 ? 'la unidad disponible' : `las ${unidades(disponible)} disponibles`}.`;
      }
      return null;
    }
    if (this.modoAjuste() === 'CONTEO') {
      if (valor < 0) return 'La cantidad contada no puede ser negativa.';
      if (valor === disponible) return 'La cantidad contada coincide con el stock disponible.';
      return null;
    }
    if (valor === 0) return 'La diferencia no puede ser 0.';
    if (disponible + valor < 0) {
      return `La resta supera ${disponible === 1 ? 'la unidad disponible' : `las ${unidades(disponible)} disponibles`}.`;
    }
    return null;
  });

  protected readonly errorCantidad = computed(() => {
    const regla = this.reglaCantidad();
    if (regla) return regla;
    const control = this.form.controls.cantidad;
    this.cantidad();
    return this.enviado() || control.touched ? textoDeValidacion(control.errors) : null;
  });

  protected readonly errorMotivo = computed(() => {
    this.estadoMotivo();
    const control = this.form.controls.motivo;
    if (!(this.enviado() || control.touched)) return null;
    return control.value.trim() === '' && control.value !== ''
      ? 'Campo obligatorio.'
      : textoDeValidacion(control.errors);
  });

  /** Con una cantidad que viola una regla, el ajuste no se puede registrar (mockup 14). */
  protected readonly bloqueado = computed(() => this.reglaCantidad() !== null);

  protected confirmar(): void {
    this.enviado.set(true);
    this.form.markAllAsTouched();
    const { cantidad, motivo } = this.form.getRawValue();
    if (this.form.invalid || this.reglaCantidad() || cantidad === null || motivo.trim() === '') return;

    const dto: AjusteStockDto =
      this.modoAjuste() === 'CONTEO'
        ? { modo: 'CONTEO', tipo: 'AJUSTE_INVENTARIO', cantidad, motivo: motivo.trim() }
        : { modo: 'DIFERENCIA', tipo: this.tipoAjuste(), cantidad, motivo: motivo.trim() };
    this.ref.close(dto);
  }
}

/** Abre el drawer y emite el ajuste si se confirma. Si se cancela, no emite. */
export function abrirAjustarStock(
  dialogo: DialogoService,
  datos: DatosAjuste,
): Observable<AjusteStockDto> {
  return dialogo
    .abrirDrawer<AjustarStock, DatosAjuste, AjusteStockDto>(AjustarStock, {
      data: datos,
      etiqueta: 'Ajustar stock',
    })
    .closed.pipe(filter((ajuste): ajuste is AjusteStockDto => !!ajuste));
}
