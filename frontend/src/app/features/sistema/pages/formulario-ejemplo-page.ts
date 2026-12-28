import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ArsPipe } from '@core/formatters/ars.pipe';
import { InputImporte } from '@core/formatters/importe.directive';
import { textoDeValidacion } from '@core/http/error-catalog';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from '@shared/forms/secciones';
import {
  BarraAcciones,
  Boton,
  Cabecera,
  Campo,
  FichaIncrustable,
  InputCampo,
  ModoFormulario,
  ModoPestanas,
  OpcionSegmentado,
  SeccionFormularioPanel,
  SeccionesFormulario,
  Segmentado,
  SelectorReferencia,
  Sello,
  SelloFicha,
  ToastService,
} from '@shared/ui';
import { fuenteEjemplo, registroEjemplo } from '../ejemplos';
import { modoFormulario } from '@shared/forms/lectura';

type CampoEjemplo =
  'nombre' | 'codigo' | 'cantidad' | 'descripcion' | 'referencia' | 'importe' | 'plazo';

const MODOS: OpcionSegmentado<ModoPestanas>[] = [
  { valor: 'siempre', etiqueta: 'Pestañas siempre' },
  { valor: 'telefono', etiqueta: 'Pestañas solo en teléfono' },
];

const VISTAS: OpcionSegmentado<'edicion' | 'lectura'>[] = [
  { valor: 'edicion', etiqueta: 'Edición' },
  { valor: 'lectura', etiqueta: 'Solo lectura' },
];

/** Valores genéricos con los que se muestra el modo lectura. */
const VALORES_LECTURA = {
  nombre: 'Registro de ejemplo',
  codigo: 'EJ-001',
  cantidad: 12,
  descripcion: 'Descripción del registro de ejemplo.',
  referencia: 1,
  importe: 150000,
  plazo: 7,
  activo: true,
  destacado: false,
};

const DISTRIBUCIONES: OpcionSegmentado<'mitades' | 'principal'>[] = [
  { valor: 'mitades', etiqueta: 'Columnas iguales' },
  { valor: 'principal', etiqueta: 'Columna principal' },
];

const AGRUPACIONES: OpcionSegmentado<'celdas' | 'columna'>[] = [
  { valor: 'celdas', etiqueta: 'Bloques en celdas propias' },
  { valor: 'columna', etiqueta: 'Bloques en una columna' },
];

const SECCIONES: SeccionCampos<CampoEjemplo>[] = [
  {
    id: 'datos',
    etiqueta: 'Datos generales',
    campos: ['nombre', 'codigo', 'cantidad', 'descripcion', 'referencia'],
  },
  { id: 'condiciones', etiqueta: 'Condiciones', campos: ['importe', 'plazo'] },
  { id: 'detalle', etiqueta: 'Detalle', campos: [] },
];

/**
 * Ejemplo del patrón Formulario para la guía: cabecera compacta, pestañas por sección con indicadores, grilla de
 * cuatro columnas y barra de acciones fija al pie. Con «Pestañas solo en teléfono», las secciones se muestran todas
 * como bloques en escritorio y tablet (mockups 18 a 20); la distribución elige columnas iguales o una principal más
 * ancha, y una sección sin título reparte sus bloques en celdas o los apila en una columna (mockups 21 a 24). Textos
 * genéricos, sin datos del negocio.
 *
 * Es también el ejemplo del formulario único de una entidad: «Solo lectura» lo muestra como ficha (mockups 33 y 40) y
 * la guía lo registra como ficha (`sistema.feature.ts`), que el selector de referencia abre en un modal con
 * `modo="ficha"`, sin cabecera ni barra. Desde esa ficha, «Ver» no abre otra.
 */
@Component({
  selector: 'app-formulario-ejemplo',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    BarraAcciones,
    Boton,
    Cabecera,
    Campo,
    InputCampo,
    InputImporte,
    SeccionFormularioPanel,
    SeccionesFormulario,
    Segmentado,
    SelectorReferencia,
    Sello,
    ArsPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .opciones-ejemplo {
      display: flex;
      flex-wrap: wrap;
      gap: var(--esp-2) var(--esp-4);
    }
  `,
  template: `
    @if (modo() !== 'ficha') {
      <app-cabecera
        compacta
        titulo="Formulario de ejemplo"
        bajada="Registro de ejemplo · código EJ-001 · los campos con * son obligatorios."
      >
        <app-sello cabecera-junto tono="neutro">Borrador</app-sello>
        <button cabecera-acciones appBoton="secundario" type="button">Acción del registro</button>
      </app-cabecera>
    }

    <form
      class="formulario"
      [class.formulario--lectura]="lectura()"
      [formGroup]="form"
      (ngSubmit)="guardar()"
      novalidate
    >
      @if (modo() !== 'ficha') {
        <div class="opciones-ejemplo">
          <app-segmentado etiqueta="Vista" [opciones]="vistas" [(valor)]="vista" />
          <app-segmentado etiqueta="Modo de las pestañas" [opciones]="modos" [(valor)]="pestanas" />
          <app-segmentado
            etiqueta="Distribución sin pestañas"
            [opciones]="distribuciones"
            [(valor)]="distribucion"
          />
          <app-segmentado
            etiqueta="Bloques de una sección sin título"
            [opciones]="agrupaciones"
            [(valor)]="agrupacion"
          />
        </div>
      }
      <app-secciones-formulario
        #ficha
        etiqueta="Secciones del ejemplo"
        [pestanas]="modo() === 'ficha' ? 'telefono' : pestanas()"
        [distribucion]="distribucion()"
        [secciones]="estado()"
      >
        <app-seccion-formulario
          seccion="datos"
          titulo="Datos generales"
          descripcion="Descripción breve de la sección, en una línea."
        >
          <div class="grilla-campos">
            <app-campo class="ocupa-2" etiqueta="Nombre" obligatorio [error]="errorDe('nombre')">
              <input appInput formControlName="nombre" maxlength="80" />
            </app-campo>
            <app-campo etiqueta="Código" obligatorio [error]="errorDe('codigo')">
              <input appInput formControlName="codigo" maxlength="20" />
            </app-campo>
            <app-campo etiqueta="Cantidad" obligatorio [error]="errorDe('cantidad')">
              <input appInput="num" type="number" formControlName="cantidad" min="0" />
            </app-campo>
            <app-campo
              class="ocupa-todo"
              etiqueta="Descripción"
              obligatorio
              ayuda="Hasta 255 caracteres."
              [error]="errorDe('descripcion')"
            >
              <textarea appInput formControlName="descripcion" rows="3" maxlength="255"></textarea>
            </app-campo>
            <app-selector-referencia
              class="ocupa-2"
              etiqueta="Registro relacionado"
              obligatorio
              ayuda="Selector de referencia: «Ver» abre la ficha en un modal."
              formControlName="referencia"
              [fuente]="fuente"
              [actual]="referenciaActual()"
              [error]="errorDe('referencia')"
            />
            <div class="ocupa-2 formulario__checks">
              <label class="check">
                <input type="checkbox" formControlName="activo" /><span>Activo</span>
              </label>
              <label class="check">
                <input type="checkbox" formControlName="destacado" /><span>Destacado</span>
              </label>
            </div>
          </div>
        </app-seccion-formulario>

        <app-seccion-formulario
          seccion="condiciones"
          titulo="Condiciones"
          descripcion="Valores numéricos de la sección."
        >
          <div seccion-cabecera class="bloque-formulario__resumen">
            <app-sello tono="adv">Requiere atención</app-sello>
            <span class="bloque-formulario__meta">Resumen junto al título.</span>
          </div>
          <div class="grilla-campos">
            <app-campo
              etiqueta="Importe"
              prefijo="$"
              obligatorio
              [valorLectura]="lectura() ? (form.controls.importe.value | ars) : null"
              [error]="errorDe('importe')"
            >
              <input
                appInput="num"
                appImporte
                type="text"
                inputmode="decimal"
                autocomplete="off"
                formControlName="importe"
              />
            </app-campo>
            <app-campo
              etiqueta="Plazo"
              sufijo="días"
              obligatorio
              [valorLectura]="lectura() ? form.controls.plazo.value + ' días' : null"
              [error]="errorDe('plazo')"
            >
              <input appInput="num" type="number" formControlName="plazo" min="0" />
            </app-campo>
          </div>
        </app-seccion-formulario>

        <app-seccion-formulario seccion="detalle" [columna]="agrupacion() === 'columna'">
          <div class="bloque-formulario">
            <div class="bloque-formulario__cabecera">
              <h2 class="bloque-formulario__titulo">Primer bloque</h2>
              <p class="formulario__intro">
                Sección sin título que agrupa dos bloques con el suyo.
              </p>
            </div>
            <p class="formulario__nota">Sin campos obligatorios: no muestra indicador.</p>
          </div>
          <div class="bloque-formulario">
            <div class="bloque-formulario__cabecera">
              <h2 class="bloque-formulario__titulo">Segundo bloque</h2>
              <a appBoton="terciario" tamanio="sm" routerLink="/sistema">Volver a la guía</a>
              <p class="formulario__intro">La acción del bloque se ubica junto a su título.</p>
            </div>
          </div>
        </app-seccion-formulario>
      </app-secciones-formulario>

      @if (modo() !== 'ficha') {
        <app-barra-acciones [aviso]="lectura() ? null : aviso()" [secciones]="ficha">
          @if (lectura()) {
            <a appBoton="terciario" routerLink="/sistema">Volver</a>
            <button appBoton="primario" type="button" (click)="vista.set('edicion')">
              Editar registro
            </button>
          } @else {
            <a appBoton="terciario" routerLink="/sistema">Cancelar</a>
            <button appBoton="primario" type="submit">Guardar cambios</button>
          }
        </app-barra-acciones>
      }
    </form>
  `,
})
export default class FormularioEjemploPage implements FichaIncrustable {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly toasts = inject(ToastService);
  private readonly ficha = viewChild.required(SeccionesFormulario);

  protected readonly form = this.fb.group({
    nombre: ['', Validators.required],
    codigo: ['', Validators.required],
    cantidad: this.fb.control<number | null>(null, Validators.required),
    descripcion: ['', Validators.required],
    importe: this.fb.control<number | null>(null, Validators.required),
    plazo: this.fb.control<number | null>(null, Validators.required),
    referencia: this.fb.control<number | null>(null, Validators.required),
    activo: [false],
    destacado: [false],
  });

  /** Parámetro de la ruta; la ficha en un modal lo recibe con el id del registro. */
  readonly id = input<string>();
  /** `ficha`: dentro de un modal, sin cabecera ni barra. */
  readonly modo = input<ModoFormulario, ModoFormulario | undefined>('edicion', {
    transform: modoFormulario,
  });

  protected readonly fuente = fuenteEjemplo();
  protected readonly vistas = VISTAS;
  protected readonly vista = signal<'edicion' | 'lectura'>('edicion');
  protected readonly lectura = computed(
    () => this.modo() !== 'edicion' || this.vista() === 'lectura',
  );
  protected readonly referenciaActual = signal(registroEjemplo(VALORES_LECTURA.referencia));

  readonly fichaTitulo = signal<string | null>('Registro de ejemplo');
  readonly fichaSello = signal<SelloFicha | null>({ texto: 'Activo', tono: 'exito' });

  protected readonly modos = MODOS;
  protected readonly pestanas = signal<ModoPestanas>('siempre');
  protected readonly distribuciones = DISTRIBUCIONES;
  protected readonly distribucion = signal<'mitades' | 'principal'>('mitades');
  protected readonly agrupaciones = AGRUPACIONES;
  protected readonly agrupacion = signal<'celdas' | 'columna'>('celdas');
  protected readonly enviado = signal(false);
  protected readonly estado = estadoSecciones(this.form, SECCIONES, this.enviado);

  constructor() {
    // En lectura, el formulario muestra valores de ejemplo y no se edita
    effect(() => {
      const lectura = this.lectura();
      untracked(() => {
        if (lectura) {
          this.form.reset(VALORES_LECTURA);
          this.form.disable();
        } else {
          this.form.enable();
        }
      });
    });
  }

  protected aviso(): string | null {
    return avisoDeErrores(this.estado());
  }

  protected errorDe(campo: CampoEjemplo): string | null {
    const control = this.form.controls[campo];
    return control.touched || this.enviado() ? textoDeValidacion(control.errors) : null;
  }

  protected guardar(): void {
    this.enviado.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.ficha().enfocarPrimerError();
      return;
    }
    this.toasts.exito('Cambios guardados.');
  }
}
