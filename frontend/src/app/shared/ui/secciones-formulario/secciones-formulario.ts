import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  viewChildren,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { Icono } from '../icono/icono';

/** Sección de un formulario por pestañas, con su estado para el indicador de la pestaña. */
export interface SeccionFormulario {
  id: string;
  etiqueta: string;
  /** Campos con error de la sección: la pestaña muestra la cantidad en tono error. */
  errores?: number;
  /** Sección sin errores después del primer intento de guardar: la pestaña muestra ✓. */
  completa?: boolean;
  /** Cantidad neutra de elementos de la sección (variantes, fotos, permisos). */
  cuenta?: number | null;
}

/**
 * Cuándo se muestran las pestañas: `siempre`, o solo en teléfono (`telefono`), para los formularios que entran completos
 * en escritorio y tablet.
 */
export type ModoPestanas = 'siempre' | 'telefono';

/** Teléfono: debajo del breakpoint sm (640 px) de `styles/_mixins.scss`. */
const TELEFONO = '(max-width: 639px)';

let siguienteId = 0;

/** Primer control con error dentro de una sección; si no es enfocable, el mensaje de error del grupo. */
const SELECTOR_ERROR = [
  '[aria-invalid="true"]',
  'input.ng-invalid.ng-touched',
  'select.ng-invalid.ng-touched',
  'textarea.ng-invalid.ng-touched',
  '.campo__error',
  '[role="alert"]',
].join(', ');

/**
 * Formulario por pestañas (patrón Formulario, mockups 03 y 16): una sección por pestaña sobre una misma superficie.
 * Cada pestaña indica sus campos con error o, después del primer intento de guardar, que está completa. Las secciones
 * ocultas siguen en el DOM, así que sus controles permanecen en el formulario. Con una sola sección no se usa.
 *
 * Con `pestanas="telefono"` (mockups 18 a 20), en escritorio y tablet no hay pestañas: las secciones se muestran todas,
 * como bloques con su título, en dos columnas desde 960 px y apiladas debajo. Una sección sin `titulo` solo agrupa: en
 * ese modo, cada uno de sus `.bloque-formulario` es un bloque propio; con `columna`, sus bloques se apilan en una sola
 * celda. Una sección `ancha` ocupa las dos columnas. Con `distribucion="principal"`, la primera columna es más ancha que
 * la segunda (7 a 5), para un bloque de datos junto a una columna de bloques breves (formulario de producto).
 *
 * <app-secciones-formulario #ficha etiqueta="Secciones del producto" [secciones]="secciones()">
 *   <app-seccion-formulario seccion="datos-generales" descripcion="Cómo se identifica el producto.">…</app-seccion-formulario>
 *   <app-seccion-formulario seccion="precio">…</app-seccion-formulario>
 * </app-secciones-formulario>
 * <app-barra-acciones [aviso]="aviso()" [secciones]="ficha">…</app-barra-acciones>
 */
@Component({
  selector: 'app-secciones-formulario',
  imports: [Icono],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ficha',
    '[class.ficha--bloques]': '!conPestanas()',
    '[class.ficha--principal]': 'distribucion() === "principal"',
  },
  template: `
    @if (conPestanas()) {
      <div class="ficha__pestanas">
        <div
          class="pestanas"
          role="tablist"
          [attr.aria-label]="etiqueta()"
          (keydown)="teclado($event)"
        >
          @for (s of secciones(); track s.id) {
            <button
              #pestana
              class="pestana"
              type="button"
              role="tab"
              [id]="idPestana(s.id)"
              [attr.aria-selected]="s.id === actual()"
              [attr.aria-controls]="idPanel(s.id)"
              [tabIndex]="s.id === actual() ? 0 : -1"
              (click)="irA(s.id)"
            >
              {{ s.etiqueta }}
              @if (s.errores) {
                <span class="contador contador--error">
                  <span aria-hidden="true">{{ s.errores }}</span>
                  <span class="sr-only">{{
                    s.errores === 1 ? '1 campo con error' : s.errores + ' campos con error'
                  }}</span>
                </span>
              } @else if (s.completa) {
                <span class="pestana__completa">
                  <app-icono nombre="check" [tamanio]="14" />
                  <span class="sr-only">Sección completa</span>
                </span>
              }
              @if (s.cuenta !== undefined && s.cuenta !== null) {
                <span class="contador">{{ s.cuenta }}</span>
              }
            </button>
          }
        </div>
      </div>
    }
    <div class="ficha__cuerpo"><ng-content /></div>
  `,
})
export class SeccionesFormulario {
  readonly secciones = input.required<SeccionFormulario[]>();
  /** Nombre accesible de la lista de pestañas: «Secciones del producto». */
  readonly etiqueta = input.required<string>();
  /** Sección visible. Sin valor, o con uno que no existe, la primera. */
  readonly activa = model<string | null>(null);
  /** Con `telefono`, las pestañas solo aparecen debajo de 640 px. */
  readonly pestanas = input<ModoPestanas>('siempre');
  /** Sin pestañas: dos columnas iguales o una principal más ancha que la segunda. */
  readonly distribucion = input<'mitades' | 'principal'>('mitades');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly botones = viewChildren<ElementRef<HTMLButtonElement>>('pestana');
  private readonly prefijo = `seccion-formulario-${++siguienteId}`;
  private readonly esTelefono = toSignal(
    inject(BreakpointObserver)
      .observe(TELEFONO)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  /** Si las secciones se recorren por pestañas; si no, se muestran todas a la vez. */
  readonly conPestanas = computed(() => this.pestanas() === 'siempre' || this.esTelefono());

  /** Sección visible efectiva. */
  readonly actual = computed(() => {
    const ids = this.secciones().map((s) => s.id);
    const activa = this.activa();
    return activa !== null && ids.includes(activa) ? activa : (ids[0] ?? null);
  });
  private readonly indice = computed(() =>
    this.secciones().findIndex((s) => s.id === this.actual()),
  );
  readonly esPrimera = computed(() => this.indice() <= 0);
  readonly esUltima = computed(() => this.indice() >= this.secciones().length - 1);

  idPestana(id: string): string {
    return `${this.prefijo}-pestana-${id}`;
  }

  idPanel(id: string): string {
    return `${this.prefijo}-panel-${id}`;
  }

  esActiva(id: string): boolean {
    return this.actual() === id;
  }

  /** Sección oculta: solo con pestañas, cuando no es la activa. */
  estaOculta(id: string): boolean {
    return this.conPestanas() && !this.esActiva(id);
  }

  /** Muestra la sección. Si la ficha quedó arriba de la pantalla, la vuelve a mostrar desde su inicio. */
  irA(id: string): void {
    if (!this.secciones().some((s) => s.id === id)) return;
    const cambia = id !== this.actual();
    this.activa.set(id);
    if (!cambia) return;
    afterNextRender(
      () => {
        const ficha = this.host.nativeElement;
        if (ficha.getBoundingClientRect().top < 0) ficha.scrollIntoView?.({ block: 'start' });
      },
      { injector: this.injector },
    );
  }

  anterior(): void {
    const destino = this.secciones()[this.indice() - 1];
    if (destino) this.irA(destino.id);
  }

  siguiente(): void {
    const destino = this.secciones()[this.indice() + 1];
    if (destino) this.irA(destino.id);
  }

  /**
   * Después de un intento de guardar con errores: muestra la primera sección con errores y enfoca su primer control
   * inválido, o lleva a su mensaje de error si el control no es enfocable (grupos de casillas). Espera al próximo
   * render, para que las pestañas y los campos ya muestren los errores del intento.
   */
  enfocarPrimerError(): void {
    afterNextRender(
      () => {
        const seccion = this.secciones().find((s) => (s.errores ?? 0) > 0);
        if (!seccion) return;
        if (!this.conPestanas() || seccion.id === this.actual()) {
          this.enfocarEn(seccion.id);
          return;
        }
        this.activa.set(seccion.id);
        afterNextRender(() => this.enfocarEn(seccion.id), { injector: this.injector });
      },
      { injector: this.injector },
    );
  }

  private enfocarEn(id: string): void {
    const panel = this.host.nativeElement.querySelector(`#${this.idPanel(id)}`);
    const destino = panel?.querySelector<HTMLElement>(SELECTOR_ERROR);
    if (!destino) return;
    if (destino.matches('input, select, textarea')) {
      destino.focus();
      return;
    }
    const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    destino.scrollIntoView?.({ behavior: reducido ? 'auto' : 'smooth', block: 'center' });
  }

  /** Flechas, Inicio y Fin según el patrón ARIA de tabs; la pestaña enfocada se muestra. */
  protected teclado(evento: KeyboardEvent): void {
    const secciones = this.secciones();
    const actual = this.indice();
    const destinos: Record<string, number> = {
      ArrowRight: (actual + 1) % secciones.length,
      ArrowLeft: (actual - 1 + secciones.length) % secciones.length,
      Home: 0,
      End: secciones.length - 1,
    };
    const destino = destinos[evento.key];
    if (destino === undefined) return;
    evento.preventDefault();
    this.irA(secciones[destino].id);
    this.botones()[destino]?.nativeElement.focus();
  }
}

/**
 * Contenido de una sección de `app-secciones-formulario`. Se oculta cuando su pestaña no está activa, sin salir del
 * DOM. La descripción breve encabeza la sección; sin pestañas, debajo de su `titulo`. Lo marcado con `seccion-cabecera`
 * (un resumen, una opción de la sección) va en la cabecera, junto al título.
 */
@Component({
  selector: 'app-seccion-formulario',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'seccion-formulario',
    '[class.seccion-formulario--grupo]': '!ficha.conPestanas() && !titulo() && !columna()',
    '[class.seccion-formulario--columna]': '!ficha.conPestanas() && columna()',
    '[class.seccion-formulario--ancha]': 'ancha()',
    '[attr.role]': 'ficha.conPestanas() ? "tabpanel" : null',
    '[id]': 'ficha.idPanel(seccion())',
    '[attr.aria-labelledby]': 'ficha.conPestanas() ? ficha.idPestana(seccion()) : null',
    '[hidden]': 'ficha.estaOculta(seccion())',
  },
  template: `
    <div class="bloque-formulario__cabecera">
      @if (!ficha.conPestanas() && titulo()) {
        <h2 class="bloque-formulario__titulo">{{ titulo() }}</h2>
      }
      <ng-content select="[seccion-cabecera]" />
      @if (descripcion()) {
        <p class="formulario__intro">{{ descripcion() }}</p>
      }
    </div>
    <ng-content />
  `,
})
export class SeccionFormularioPanel {
  /** Id de la sección, el mismo que en `secciones` de la ficha. */
  readonly seccion = input.required<string>();
  readonly descripcion = input<string | null>(null);
  /**
   * Título de la sección cuando se muestra sin pestañas («Identificación y contacto»). Sin título, la sección solo
   * agrupa bloques que llevan el suyo.
   */
  readonly titulo = input<string | null>(null);
  /** Sin pestañas, la sección ocupa las dos columnas de la ficha (por ejemplo, una lista larga de opciones). */
  readonly ancha = input(false, { transform: booleanAttribute });
  /** Sin pestañas y sin `titulo`, apila sus `.bloque-formulario` en una sola celda de la ficha. */
  readonly columna = input(false, { transform: booleanAttribute });

  protected readonly ficha = inject(SeccionesFormulario);
}
