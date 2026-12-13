import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type FormControl,
} from '@angular/forms';
import { Observable, filter } from 'rxjs';
import { formatearArs } from '@core/formatters/ars.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { textoDeValidacion } from '@core/http/error-catalog';
import { maxDecimales } from '@shared/forms/validators/decimales';
import { Boton, Campo, DialogoService, Drawer, InputCampo } from '@shared/ui';
import { BultoAltaDto, BultoPropuestoDto } from '../data-access/models/pedidos.dto';

/** Bultos de un pedido como máximo, igual que en el backend. */
export const BULTOS_MAXIMOS = 20;
const MEDIDA_MAXIMA = 999_999.99;

type Medida = 'pesoKg' | 'largoCm' | 'anchoCm' | 'altoCm';
type CampoBulto = Medida | 'valorDeclarado';
type FormBulto = FormGroup<Record<CampoBulto, FormControl<number | null>>>;

export interface DatosEditarBultos {
  venta: string;
  /** Bultos registrados; sin ninguno, el drawer abre con el propuesto (RNS-ENV-15). */
  bultos: BultoAltaDto[];
  propuesto: BultoPropuestoDto | null;
  /** Suma de los subtotales de las líneas: tope de los valores declarados (RNS-ENV-09). */
  valorLineas: number;
}

/**
 * Drawer de los bultos de un pedido pendiente de preparación (decisiones de implementación, BULTO). Abre con los
 * registrados o, si no hay ninguno, con el bulto que propone el sistema, y permite dividir la mercadería en más bultos.
 * Cierra con la lista confirmada; quien lo abre llama a la API.
 */
@Component({
  selector: 'app-editar-bultos',
  imports: [ReactiveFormsModule, Drawer, Campo, InputCampo, InputImporte, Boton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="'Bultos del pedido de la venta ' + datos.venta">
      <form
        id="form-bultos"
        class="formulario bultos"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        <p class="t-sec">
          Peso en kilogramos y medidas en centímetros, con hasta dos decimales. El valor declarado
          de cada bulto es el subtotal de las líneas que contiene.
        </p>
        @if (datos.bultos.length === 0 && datos.propuesto) {
          <p class="t-peq t-sec">
            Datos propuestos a partir del catálogo: peso unitario por cantidad y la mayor medida de
            las variantes. Los datos sin valor en el catálogo se completan a mano.
          </p>
        }
        @for (grupo of bultos.controls; track grupo; let i = $index) {
          <fieldset class="bloque-formulario bultos__bulto" [formGroup]="grupo">
            <div class="bloque-formulario__cabecera">
              <legend class="bloque-formulario__titulo">Bulto {{ i + 1 }}</legend>
              @if (bultos.length > 1) {
                <button appBoton="terciario" tamanio="sm" type="button" (click)="quitar(i)">
                  Quitar
                </button>
              }
            </div>
            <div class="grilla-campos bultos__grilla">
              @for (medida of medidas; track medida.clave) {
                <app-campo
                  [etiqueta]="medida.etiqueta"
                  [sufijo]="medida.sufijo"
                  obligatorio
                  [error]="errorDe(grupo, medida.clave)"
                >
                  <input
                    appInput="num"
                    type="number"
                    inputmode="decimal"
                    min="0"
                    step="0.01"
                    [formControlName]="medida.clave"
                  />
                </app-campo>
              }
              <app-campo
                class="ocupa-2"
                etiqueta="Valor declarado"
                prefijo="$"
                obligatorio
                [error]="errorDe(grupo, 'valorDeclarado')"
              >
                <input
                  appInput="num"
                  appImporte
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  formControlName="valorDeclarado"
                />
              </app-campo>
            </div>
          </fieldset>
        }
        <div class="bultos__pie">
          @if (bultos.length < maximo) {
            <button appBoton="secundario" tamanio="sm" type="button" (click)="agregar()">
              Agregar bulto
            </button>
          }
          <p class="t-peq" [class.bultos__excedido]="excedido()" role="status">
            Valor declarado: {{ declaradoTexto() }} de {{ lineasTexto }}.
            @if (excedido()) {
              La suma supera el importe de las líneas de la venta.
            }
          </p>
        </div>
      </form>
      <ng-container drawer-pie>
        <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
        <button appBoton="primario" type="submit" form="form-bultos">Guardar bultos</button>
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .bultos {
      display: flex;
      flex-direction: column;
      gap: var(--esp-4);
    }
    .bultos__bulto {
      margin: 0;
      padding: 0;
      border: 0;
    }
    .bultos__grilla {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .bultos__pie {
      display: flex;
      flex-direction: column;
      gap: var(--esp-3);
      align-items: flex-start;
    }
    .bultos__excedido {
      color: var(--error);
    }
  `,
})
export class EditarBultos {
  protected readonly datos = inject<DatosEditarBultos>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<BultoAltaDto[]>>(DialogRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly maximo = BULTOS_MAXIMOS;
  protected readonly medidas: { clave: Medida; etiqueta: string; sufijo: string }[] = [
    { clave: 'pesoKg', etiqueta: 'Peso', sufijo: 'kg' },
    { clave: 'largoCm', etiqueta: 'Largo', sufijo: 'cm' },
    { clave: 'anchoCm', etiqueta: 'Ancho', sufijo: 'cm' },
    { clave: 'altoCm', etiqueta: 'Alto', sufijo: 'cm' },
  ];
  protected readonly enviado = signal(false);
  protected readonly bultos: FormArray<FormBulto> = this.fb.array(
    this.inicial().map((b) => this.grupo(b)),
  );
  /** Contenedor de la lista: sin él, el envío del formulario recarga la página. */
  protected readonly form = this.fb.group({ bultos: this.bultos });
  protected readonly lineasTexto = formatearArs(this.datos.valorLineas);

  private readonly valores = toSignal(this.bultos.valueChanges, {
    initialValue: this.bultos.value,
  });
  private readonly declarado = computed(() =>
    this.valores().reduce((suma, b) => suma + Math.round((b.valorDeclarado ?? 0) * 100), 0),
  );
  protected readonly declaradoTexto = computed(() => formatearArs(this.declarado() / 100));
  protected readonly excedido = computed(
    () => this.declarado() > Math.round(this.datos.valorLineas * 100),
  );

  private inicial(): Partial<Record<CampoBulto, number | null>>[] {
    if (this.datos.bultos.length > 0) return this.datos.bultos;
    return [this.datos.propuesto ?? { valorDeclarado: this.datos.valorLineas }];
  }

  private grupo(valores: Partial<Record<CampoBulto, number | null>> = {}): FormBulto {
    const medida = (valor: number | null | undefined) =>
      this.fb.control<number | null>(valor ?? null, [
        Validators.required,
        Validators.min(0.01),
        Validators.max(MEDIDA_MAXIMA),
        maxDecimales(2),
      ]);
    return this.fb.group({
      pesoKg: medida(valores.pesoKg),
      largoCm: medida(valores.largoCm),
      anchoCm: medida(valores.anchoCm),
      altoCm: medida(valores.altoCm),
      valorDeclarado: medida(valores.valorDeclarado),
    });
  }

  protected agregar(): void {
    this.bultos.push(this.grupo({ valorDeclarado: null }));
  }

  protected quitar(indice: number): void {
    this.bultos.removeAt(indice);
  }

  protected errorDe(grupo: FormBulto, campo: CampoBulto): string | null {
    const control = grupo.controls[campo];
    if (!(control.touched || this.enviado())) return null;
    if (control.errors?.['min']) return 'Debe ser mayor que 0.';
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    this.enviado.set(true);
    if (this.bultos.invalid || this.excedido()) {
      this.bultos.markAllAsTouched();
      return;
    }
    this.ref.close(this.bultos.getRawValue() as BultoAltaDto[]);
  }
}

/** Abre el drawer de los bultos. Emite la lista confirmada; si se cierra o se cancela, no emite. */
export function abrirEditarBultos(
  dialogo: DialogoService,
  datos: DatosEditarBultos,
): Observable<BultoAltaDto[]> {
  return dialogo
    .abrirDrawer<EditarBultos, DatosEditarBultos, BultoAltaDto[]>(EditarBultos, {
      data: datos,
      etiqueta: `Bultos del pedido de la venta ${datos.venta}`,
    })
    .closed.pipe(filter((bultos): bultos is BultoAltaDto[] => bultos !== undefined));
}
