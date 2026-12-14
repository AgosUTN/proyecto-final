import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { nombreVariante } from '@core/formatters/texto';
import { Boton, Campo, FuenteReferencia, Icono, InputCampo, SelectorReferencia } from '@shared/ui';
import { CANTIDAD_MAXIMA, CONCEPTO_IMPORTE } from '../data-access/comprobante';
import { LineaComprobanteDto } from '../data-access/models/comprobante.dto';

export type LineaNotaForm = FormGroup<{
  lineaFacturaId: FormControl<number | null>;
  /** Unidades, importe o la incidencia de un remito (`conceptoDeIncidencia`). */
  concepto: FormControl<string>;
  cantidad: FormControl<number | null>;
  precioUnitario: FormControl<number | null>;
  importe: FormControl<number | null>;
}>;

export interface OpcionConcepto {
  valor: string;
  texto: string;
  /** Ya lo acredita otra línea de la nota. */
  ocupado: boolean;
}

/** Línea de la nota de crédito con lo que la pantalla deriva de ella y de la línea de factura que acredita. */
export interface VistaLineaNota {
  control: LineaNotaForm;
  linea: LineaComprobanteDto | null;
  conceptos: OpcionConcepto[];
  subtotal: number | null;
  nota: string | null;
  errores: Record<'lineaFacturaId' | 'cantidad' | 'precioUnitario' | 'importe', string | null>;
}

/**
 * Líneas de una nota de crédito: la línea de la factura que acreditan y su concepto, que son unidades, un ajuste de
 * importe o la incidencia de un remito. Solo presenta: las reglas y los totales son de la página.
 */
@Component({
  selector: 'app-lineas-nota',
  imports: [
    ReactiveFormsModule,
    ArsPipe,
    InputImporte,
    Boton,
    Campo,
    Icono,
    InputCampo,
    SelectorReferencia,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lineas lineas-nota">
      <div class="lineas__tabla">
        <div class="lineas__encabezado" aria-hidden="true">
          <span>Línea de la factura</span>
          <span>Concepto</span>
          <span class="lineas__num">Cantidad</span>
          <span class="lineas__num">Precio unitario</span>
          <span class="lineas__num">Importe</span>
          <span></span>
        </div>
        @for (vista of vistas(); track vista.control; let i = $index) {
          <div
            class="lineas__fila"
            role="group"
            [attr.aria-label]="'Línea ' + (i + 1) + (vista.linea ? ', ' + nombre(vista.linea) : '')"
            [formGroup]="vista.control"
          >
            <app-selector-referencia
              class="lineas__celda--ancha"
              [etiqueta]="'Línea de la factura que acredita la línea ' + (i + 1)"
              etiquetaOculta
              tamanio="sm"
              placeholder="SKU o nombre del producto"
              formControlName="lineaFacturaId"
              [fuente]="fuente()"
              [actual]="vista.linea"
              [error]="vista.errores.lineaFacturaId"
              (seleccion)="elegir.emit({ linea: vista.control, acreditada: $event })"
            />
            <app-campo class="lineas__celda--ancha" etiqueta="Concepto">
              <select
                appInput
                formControlName="concepto"
                (change)="cambiarConcepto.emit(vista.control)"
              >
                @for (opcion of vista.conceptos; track opcion.valor) {
                  <option [value]="opcion.valor" [disabled]="opcion.ocupado">
                    {{ opcion.texto }}
                  </option>
                }
              </select>
            </app-campo>
            @if (vista.control.controls.concepto.value === porImporte) {
              <span class="lineas__cifra">
                <span class="lineas__etiqueta">Cantidad</span>
                <span>—</span>
              </span>
              <span class="lineas__cifra">
                <span class="lineas__etiqueta">Precio unitario</span>
                <span>—</span>
              </span>
              <app-campo etiqueta="Importe" prefijo="$" [error]="vista.errores.importe">
                <input
                  appInput="num"
                  appImporte
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  formControlName="importe"
                />
              </app-campo>
            } @else {
              <app-campo etiqueta="Cantidad" [error]="vista.errores.cantidad">
                <input
                  appInput="num"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  step="1"
                  [max]="cantidadMaxima"
                  formControlName="cantidad"
                />
              </app-campo>
              <app-campo
                etiqueta="Precio unitario"
                prefijo="$"
                [error]="vista.errores.precioUnitario"
              >
                <input
                  appInput="num"
                  appImporte
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  formControlName="precioUnitario"
                />
              </app-campo>
              <span class="lineas__cifra">
                <span class="lineas__etiqueta">Importe</span>
                <span>{{ vista.subtotal === null ? '—' : (vista.subtotal | ars) }}</span>
              </span>
            }
            <span class="lineas__quitar">
              <button
                appBoton="neutro"
                tamanio="sm"
                soloIcono
                type="button"
                [attr.aria-label]="'Quitar la línea ' + (i + 1)"
                (click)="quitar.emit(i)"
              >
                <app-icono nombre="eliminar" [tamanio]="16" />
              </button>
            </span>
            @if (vista.nota) {
              <p class="lineas__aviso lineas-nota__nota">{{ vista.nota }}</p>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    /* Línea de la factura, concepto, cantidad, precio unitario, importe y quitar */
    .lineas-nota {
      --lineas-columnas: minmax(0, 1fr) minmax(180px, 280px) 92px 148px 148px 32px;
    }

    .lineas-nota__nota {
      margin: 0;
      font: var(--t-peq);
      color: var(--carbon-600);
    }
  `,
})
export class LineasNota {
  readonly vistas = input.required<VistaLineaNota[]>();
  readonly fuente = input.required<FuenteReferencia<LineaComprobanteDto>>();

  readonly elegir = output<{ linea: LineaNotaForm; acreditada: LineaComprobanteDto }>();
  readonly cambiarConcepto = output<LineaNotaForm>();
  readonly quitar = output<number>();

  protected readonly cantidadMaxima = CANTIDAD_MAXIMA;
  protected readonly porImporte = CONCEPTO_IMPORTE;
  protected readonly nombre = nombreVariante;
}
