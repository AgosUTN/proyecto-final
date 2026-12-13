import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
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

/** Sección de una página que en teléfono se muestra como pestaña. */
export interface SeccionPagina {
  id: string;
  etiqueta: string;
  /** Cantidad de elementos de la sección (productos, cuotas). */
  cuenta?: number | null;
  /** Campos con error de la sección: la pestaña muestra la cantidad en tono error. */
  errores?: number;
}

/** Teléfono: debajo del breakpoint sm (640 px) de `styles/_mixins.scss`. */
const TELEFONO = '(max-width: 639px)';

let siguienteId = 0;

/**
 * Pestañas de una página con varios paneles (detalle, punto de venta, ficha de un cliente), solo en teléfono: en
 * escritorio y tablet no se muestran y los paneles quedan todos a la vista. Cada panel indica su sección con
 * `appSeccionPagina`; los de las demás secciones siguen en el DOM, ocultos. Los formularios de un maestro usan
 * `app-secciones-formulario`.
 *
 * <app-secciones-pagina #paginas etiqueta="Secciones de la venta" [secciones]="secciones()" />
 * <app-panel titulo="Comprador" [appSeccionPagina]="paginas" seccion="cliente">…</app-panel>
 */
@Component({
  selector: 'app-secciones-pagina',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'secciones-pagina', '[hidden]': '!conPestanas()' },
  template: `
    @if (conPestanas()) {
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
            } @else if (s.cuenta !== undefined && s.cuenta !== null) {
              <span class="contador">{{ s.cuenta }}</span>
            }
          </button>
        }
      </div>
    }
  `,
})
export class SeccionesPagina {
  readonly secciones = input.required<SeccionPagina[]>();
  /** Nombre accesible de la lista de pestañas: «Secciones de la venta». */
  readonly etiqueta = input.required<string>();
  /** Sección visible en teléfono. Sin valor, o con uno que no existe, la primera. */
  readonly activa = model<string | null>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly botones = viewChildren<ElementRef<HTMLButtonElement>>('pestana');
  private readonly prefijo = `seccion-pagina-${++siguienteId}`;

  readonly conPestanas = toSignal(
    inject(BreakpointObserver)
      .observe(TELEFONO)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  /** Sección visible efectiva. */
  readonly actual = computed(() => {
    const ids = this.secciones().map((s) => s.id);
    const activa = this.activa();
    return activa !== null && ids.includes(activa) ? activa : (ids[0] ?? null);
  });

  idPestana(id: string): string {
    return `${this.prefijo}-${id}`;
  }

  estaOculta(id: string): boolean {
    return this.conPestanas() && this.actual() !== id;
  }

  /** Muestra la sección. Si sus pestañas quedaron arriba de la pantalla, la vuelve a mostrar desde su inicio. */
  irA(id: string): void {
    if (!this.secciones().some((s) => s.id === id) || id === this.actual()) return;
    this.activa.set(id);
    afterNextRender(
      () => {
        const contenedor = this.host.nativeElement.parentElement;
        const tope = this.host.nativeElement.offsetTop;
        if (contenedor && window.scrollY > tope) window.scrollTo?.({ top: tope });
      },
      { injector: this.injector },
    );
  }

  /** Flechas, Inicio y Fin según el patrón ARIA de tabs; la pestaña enfocada se muestra. */
  protected teclado(evento: KeyboardEvent): void {
    const secciones = this.secciones();
    const actual = secciones.findIndex((s) => s.id === this.actual());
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
 * Panel, tabla o columna de una página que pertenece a una sección de `app-secciones-pagina`. En teléfono se oculta
 * mientras otra pestaña está activa, sin salir del DOM. Varios elementos pueden compartir la sección.
 */
@Directive({
  selector: '[appSeccionPagina]',
  host: {
    class: 'seccion-pagina',
    '[hidden]': 'paginas().estaOculta(seccion())',
  },
})
export class SeccionDePagina {
  readonly paginas = input.required<SeccionesPagina>({ alias: 'appSeccionPagina' });
  /** Id de la sección, el mismo que en `secciones`. */
  readonly seccion = input.required<string>();
}
