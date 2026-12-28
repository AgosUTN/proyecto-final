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
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Observable, filter, map, startWith } from 'rxjs';
import { InputImporte } from '@core/formatters/importe.directive';
import { ApiError } from '@core/http/api-error';
import { textoDeError, textoDeValidacion } from '@core/http/error-catalog';
import { applyServerErrors } from '@shared/forms/server-errors';
import { maxDecimales } from '@shared/forms/validators/decimales';
import {
  Alerta,
  Boton,
  Campo,
  DialogoService,
  Drawer,
  InputCampo,
  SelectorReferencia,
  Sello,
} from '@shared/ui';
import { DescuentosApi } from '../data-access/descuentos.api';
import {
  CANTIDAD_MINIMA_MAXIMA,
  ESTADO_DESCUENTO,
  NOMBRE_MAXIMO,
  TEXTO_APLICABLE_A,
  TEXTO_TIPO,
  esModificable,
  hoyEnArgentina,
  textoDeCantidad,
  textoDeValor,
  textoDeFecha,
  textoDeVigencia,
} from '../data-access/descuentos';
import {
  AplicableA,
  DescuentoAltaDto,
  DescuentoDetalleDto,
  TipoDescuento,
} from '../data-access/models/descuento.dto';
import {
  AlcanceReferencia,
  fuenteCategorias,
  fuenteProductos,
  fuenteVariantes,
} from '../data-access/referencias';

export interface DatosEditarDescuento {
  /** Descuento a editar o a ver, o `null` para el alta. */
  descuento: DescuentoDetalleDto | null;
  /** Guarda en la API. Lo provee la página. */
  guardar(dto: DescuentoAltaDto): Observable<DescuentoDetalleDto>;
  /** Abre en solo lectura («Ver»): con «Cerrar» y, si el descuento es modificable, «Editar». */
  lectura?: boolean;
}

const ENTERO = Validators.pattern(/^\d+$/);
const ALCANCES: AplicableA[] = ['TODA_TIENDA', 'CATEGORIA', 'PRODUCTO', 'PRODUCTO_VARIANTE'];
const TIPOS: TipoDescuento[] = ['PORCENTAJE', 'FIJO_MONTO'];

type CampoDescuento =
  | 'nombre'
  | 'aplicableA'
  | 'alcanceId'
  | 'tipoDescuento'
  | 'valor'
  | 'cantidadMinimaCompra'
  | 'fechaInicio'
  | 'fechaFin';

/** Campo de la API que corresponde a cada alcance, para ubicar sus errores en el selector. */
const CAMPO_DEL_ALCANCE: Record<string, CampoDescuento> = {
  categoriaId: 'alcanceId',
  productoId: 'alcanceId',
  varianteId: 'alcanceId',
};

/** Ubica en el selector del alcance los errores que la API informa en `categoriaId`, `productoId` o `varianteId`. */
function conCamposDelFormulario(error: unknown): unknown {
  if (!(error instanceof ApiError) || !error.campos) return error;
  return {
    campos: Object.fromEntries(
      Object.entries(error.campos).map(([campo, codigo]) => [
        CAMPO_DEL_ALCANCE[campo] ?? campo,
        codigo,
      ]),
    ),
  };
}

function codigoDe(error: unknown): string {
  return error instanceof ApiError ? error.code : '';
}

/** La fecha de fin no es anterior a la de inicio (decisiones de implementación, DESCUENTO). */
function finNoAnterior(grupo: AbstractControl): ValidationErrors | null {
  const inicio = grupo.get('fechaInicio')?.value as string;
  const fin = grupo.get('fechaFin');
  if (!fin || !inicio || !fin.value) return null;
  const errores = { ...(fin.errors ?? {}) };
  if (fin.value < inicio) errores['finAnterior'] = true;
  else delete errores['finAnterior'];
  fin.setErrors(Object.keys(errores).length ? errores : null, { emitEvent: false });
  return null;
}

/**
 * Drawer de alta, edición y consulta de un descuento (decisiones de implementación, DESCUENTO). El alcance elige la
 * relación: ninguna para toda la tienda, o una categoría, un producto o una variante con el selector de referencia. Las
 * escalas por cantidad se arman con varios descuentos de distinta cantidad mínima: rige el de mayor beneficio.
 */
@Component({
  selector: 'app-editar-descuento',
  imports: [
    ReactiveFormsModule,
    Drawer,
    Campo,
    InputCampo,
    InputImporte,
    SelectorReferencia,
    Boton,
    Alerta,
    Sello,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [titulo]="titulo()">
      <form
        id="form-descuento"
        class="formulario descuento"
        [class.formulario--lectura]="lectura()"
        [formGroup]="form"
        (ngSubmit)="confirmar()"
        novalidate
      >
        @if (lectura() && datos.descuento; as d) {
          <div class="descuento__estado">
            <app-sello [tono]="estado(d).tono">{{ estado(d).texto }}</app-sello>
            @if (d.fechaCancelacion) {
              <span class="t-sec"
                >Cancelado el
                {{
                  textoDeVigencia({
                    fechaInicio: d.fechaCancelacion,
                    fechaFin: d.fechaCancelacion,
                  })
                }}.</span
              >
            }
          </div>
        }

        @if (errorAccion(); as mensaje) {
          <app-alerta tono="error" rol="alert" titulo="La promoción no se guardó.">{{
            mensaje
          }}</app-alerta>
        }

        <app-campo
          etiqueta="Nombre"
          obligatorio
          ayuda="Ejemplo: Semana de la cristalería."
          [error]="error('nombre')"
        >
          <input
            appInput
            type="text"
            autocomplete="off"
            [maxlength]="nombreMaximo"
            formControlName="nombre"
          />
        </app-campo>

        <app-campo etiqueta="Alcance" obligatorio [error]="error('aplicableA')">
          <select appInput formControlName="aplicableA">
            @for (a of alcances; track a) {
              <option [value]="a">{{ textoAplicable[a] }}</option>
            }
          </select>
        </app-campo>

        @switch (valores().aplicableA) {
          @case ('CATEGORIA') {
            <app-selector-referencia
              etiqueta="Categoría"
              obligatorio
              ayuda="Incluye sus subcategorías."
              formControlName="alcanceId"
              [fuente]="fuenteCategoria"
              [actual]="actual()"
              [soloLectura]="lectura()"
              [error]="error('alcanceId')"
            />
          }
          @case ('PRODUCTO') {
            <app-selector-referencia
              etiqueta="Producto"
              obligatorio
              ayuda="Incluye todas sus variantes."
              placeholder="Buscar por nombre o código interno"
              formControlName="alcanceId"
              [fuente]="fuenteProducto"
              [actual]="actual()"
              [soloLectura]="lectura()"
              [error]="error('alcanceId')"
            />
          }
          @case ('PRODUCTO_VARIANTE') {
            <app-selector-referencia
              etiqueta="Variante"
              obligatorio
              placeholder="Buscar por producto o SKU"
              formControlName="alcanceId"
              [fuente]="fuenteVariante"
              [actual]="actual()"
              [soloLectura]="lectura()"
              [error]="error('alcanceId')"
            />
          }
        }

        <div class="descuento__fila">
          <app-campo etiqueta="Tipo" obligatorio [error]="error('tipoDescuento')">
            <select appInput formControlName="tipoDescuento">
              @for (t of tipos; track t) {
                <option [value]="t">{{ textoTipo[t] }}</option>
              }
            </select>
          </app-campo>

          <app-campo
            [etiqueta]="porcentaje() ? 'Porcentaje' : 'Importe por unidad'"
            obligatorio
            [prefijo]="porcentaje() ? null : '$'"
            [sufijo]="porcentaje() ? '%' : null"
            [ayuda]="porcentaje() ? 'De 0,01 a 100.' : 'Se descuenta de cada unidad.'"
            [valorLectura]="lectura() ? textoValor() : null"
            [error]="error('valor')"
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
        </div>

        <app-campo
          etiqueta="Cantidad mínima por línea"
          obligatorio
          ayuda="Unidades de la línea desde las que rige la promoción."
          [valorLectura]="lectura() ? textoCantidad() : null"
          [error]="error('cantidadMinimaCompra')"
        >
          <input
            appInput="num"
            type="number"
            inputmode="numeric"
            min="1"
            [max]="cantidadMaxima"
            step="1"
            formControlName="cantidadMinimaCompra"
          />
        </app-campo>

        <div class="descuento__fila">
          <app-campo
            etiqueta="Desde"
            obligatorio
            [valorLectura]="lectura() ? textoDeFecha(valores().fechaInicio) : null"
            [error]="error('fechaInicio')"
          >
            <input appInput type="date" formControlName="fechaInicio" />
          </app-campo>
          <app-campo
            etiqueta="Hasta"
            obligatorio
            ayuda="Inclusive."
            [valorLectura]="lectura() ? textoDeFecha(valores().fechaFin) : null"
            [error]="error('fechaFin')"
          >
            <input appInput type="date" [min]="valores().fechaInicio" formControlName="fechaFin" />
          </app-campo>
        </div>

        @if (!lectura()) {
          <app-alerta tono="info" titulo="Superposición de promociones" rol="status">
            Si varias promociones alcanzan una misma línea, rige el de mayor beneficio y no se
            suman. Para un descuento escalonado, crear una promoción por cada cantidad mínima.
          </app-alerta>
        }
      </form>

      <ng-container drawer-pie>
        @if (lectura()) {
          <button appBoton="terciario" type="button" (click)="ref.close()">Cerrar</button>
          @if (modificable) {
            <button appBoton="primario" type="button" (click)="editar()">Editar</button>
          }
        } @else {
          <button appBoton="terciario" type="button" (click)="ref.close()">Cancelar</button>
          <button appBoton="primario" type="submit" form="form-descuento" [cargando]="guardando()">
            {{ edicion ? 'Guardar cambios' : 'Crear promoción' }}
          </button>
        }
      </ng-container>
    </app-drawer>
  `,
  styles: `
    .descuento {
      display: flex;
      flex-direction: column;
      gap: var(--esp-5);
    }
    .descuento__fila {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--esp-4);
    }
    .descuento__estado {
      display: flex;
      align-items: center;
      gap: var(--esp-3);
    }
  `,
})
export class EditarDescuento {
  protected readonly datos = inject<DatosEditarDescuento>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<DescuentoDetalleDto>>(DialogRef);
  private readonly api = inject(DescuentosApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly edicion = this.datos.descuento !== null;
  protected readonly modificable =
    this.datos.descuento !== null && esModificable(this.datos.descuento);
  protected readonly lectura = signal(this.datos.lectura ?? false);

  protected readonly alcances = ALCANCES;
  protected readonly tipos = TIPOS;
  protected readonly textoAplicable = TEXTO_APLICABLE_A;
  protected readonly textoTipo = TEXTO_TIPO;
  protected readonly textoDeVigencia = textoDeVigencia;
  protected readonly textoDeFecha = textoDeFecha;
  protected readonly nombreMaximo = NOMBRE_MAXIMO;
  protected readonly cantidadMaxima = CANTIDAD_MINIMA_MAXIMA;
  protected readonly fuenteCategoria = fuenteCategorias(this.api);
  protected readonly fuenteProducto = fuenteProductos(this.api);
  protected readonly fuenteVariante = fuenteVariantes(this.api);

  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly form = this.formulario();

  protected readonly valores = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue()),
    ),
    { initialValue: this.form.getRawValue() },
  );

  protected readonly porcentaje = computed(() => this.valores().tipoDescuento === 'PORCENTAJE');

  /** Registro elegido que informa el detalle, para que el selector muestre su nombre. */
  protected readonly actual = computed<AlcanceReferencia | null>(() => {
    const d = this.datos.descuento;
    if (!d || this.valores().aplicableA !== d.aplicableA) return null;
    if (d.categoria) return d.categoria;
    if (d.producto) return d.producto;
    if (d.variante)
      return { id: d.variante.id, nombre: d.variante.nombre, codigo: d.variante.codigoSku };
    return null;
  });

  protected readonly titulo = computed(() => {
    if (this.lectura()) return this.datos.descuento?.nombre ?? 'Promoción';
    return this.edicion ? 'Editar promoción' : 'Nueva promoción';
  });

  protected readonly textoValor = computed(() => {
    const { tipoDescuento, valor } = this.valores();
    return valor === null ? '' : textoDeValor({ tipoDescuento, valor });
  });
  protected readonly textoCantidad = computed(() =>
    textoDeCantidad(this.valores().cantidadMinimaCompra ?? 1),
  );

  constructor() {
    this.form.controls.tipoDescuento.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((tipo) => this.aplicarTipo(tipo));
    this.form.controls.aplicableA.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((alcance) => this.aplicarAlcance(alcance, true));
    this.aplicarTipo(this.form.controls.tipoDescuento.value);
    this.aplicarAlcance(this.form.controls.aplicableA.value, false);
    if (this.lectura()) this.form.disable({ emitEvent: false });
  }

  protected estado(d: DescuentoDetalleDto) {
    return ESTADO_DESCUENTO[d.estado];
  }

  /** Pasa de la vista en solo lectura a la edición, en el mismo drawer. */
  protected editar(): void {
    this.lectura.set(false);
    this.form.enable({ emitEvent: false });
    this.aplicarAlcance(this.form.controls.aplicableA.value, false);
  }

  protected error(campo: CampoDescuento): string | null {
    const control = this.form.controls[campo];
    if (control.disabled || !(control.touched || this.enviado())) return null;
    if (control.errors?.['finAnterior'])
      return 'La fecha de fin no puede ser anterior a la de inicio.';
    return textoDeValidacion(control.errors);
  }

  protected confirmar(): void {
    if (this.lectura() || this.guardando()) return;
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.guardando.set(true);
    this.errorAccion.set(null);
    const v = this.form.getRawValue();
    const id = v.alcanceId;
    // Los validadores garantizan los campos obligatorios
    const dto: DescuentoAltaDto = {
      nombre: v.nombre,
      tipoDescuento: v.tipoDescuento,
      valor: v.valor as number,
      aplicableA: v.aplicableA,
      categoriaId: v.aplicableA === 'CATEGORIA' ? id : null,
      productoId: v.aplicableA === 'PRODUCTO' ? id : null,
      varianteId: v.aplicableA === 'PRODUCTO_VARIANTE' ? id : null,
      fechaInicio: v.fechaInicio,
      fechaFin: v.fechaFin,
      cantidadMinimaCompra: v.cantidadMinimaCompra as number,
    };
    this.datos
      .guardar(dto)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (descuento) => this.ref.close(descuento),
        error: (error: unknown) => {
          this.guardando.set(false);
          if (!applyServerErrors(this.form, conCamposDelFormulario(error)))
            this.errorAccion.set(textoDeError(codigoDe(error)));
        },
      });
  }

  private formulario() {
    const d = this.datos.descuento;
    const hoy = hoyEnArgentina();
    return this.fb.group(
      {
        nombre: [d?.nombre ?? '', [Validators.required, Validators.maxLength(NOMBRE_MAXIMO)]],
        aplicableA: this.fb.control<AplicableA>(d?.aplicableA ?? 'TODA_TIENDA'),
        alcanceId: this.fb.control<number | null>(
          d?.categoria?.id ?? d?.producto?.id ?? d?.variante?.id ?? null,
          Validators.required,
        ),
        tipoDescuento: this.fb.control<TipoDescuento>(d?.tipoDescuento ?? 'PORCENTAJE'),
        valor: this.fb.control<number | null>(d?.valor ?? null, [
          Validators.required,
          Validators.min(0.01),
          maxDecimales(2),
        ]),
        cantidadMinimaCompra: this.fb.control<number | null>(d?.cantidadMinimaCompra ?? 1, [
          Validators.required,
          Validators.min(1),
          Validators.max(CANTIDAD_MINIMA_MAXIMA),
          ENTERO,
        ]),
        fechaInicio: [d?.fechaInicio ?? hoy, Validators.required],
        fechaFin: [d?.fechaFin ?? '', Validators.required],
      },
      { validators: finNoAnterior },
    );
  }

  /** Con porcentaje, el valor no supera 100. */
  private aplicarTipo(tipo: TipoDescuento): void {
    const valor = this.form.controls.valor;
    valor.setValidators([
      Validators.required,
      Validators.min(0.01),
      maxDecimales(2),
      ...(tipo === 'PORCENTAJE' ? [Validators.max(100)] : []),
    ]);
    valor.updateValueAndValidity({ emitEvent: false });
  }

  /** Toda la tienda no lleva relación; al cambiar de alcance, la elegida se descarta. */
  private aplicarAlcance(alcance: AplicableA, limpiar: boolean): void {
    const control = this.form.controls.alcanceId;
    if (limpiar) control.setValue(null, { emitEvent: false });
    if (alcance === 'TODA_TIENDA') control.disable({ emitEvent: false });
    else if (!this.lectura()) control.enable({ emitEvent: false });
  }
}

/**
 * Abre el drawer de alta (`descuento` nulo), de edición o, con `lectura`, de consulta. Emite el descuento guardado; si
 * se cierra o se cancela, no emite.
 */
export function abrirEditarDescuento(
  dialogo: DialogoService,
  datos: DatosEditarDescuento,
): Observable<DescuentoDetalleDto> {
  const nombre = datos.descuento?.nombre;
  return dialogo
    .abrirDrawer<EditarDescuento, DatosEditarDescuento, DescuentoDetalleDto>(EditarDescuento, {
      data: datos,
      etiqueta: !nombre
        ? 'Nueva promoción'
        : datos.lectura
          ? `Promoción ${nombre}`
          : `Editar la promoción ${nombre}`,
    })
    .closed.pipe(filter((d): d is DescuentoDetalleDto => d !== undefined));
}
