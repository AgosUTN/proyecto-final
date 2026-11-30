import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

export interface SeccionIndice {
  /** Id del elemento de la sección (por ejemplo, el `id` de su `app-panel`). */
  id: string;
  etiqueta: string;
}

/**
 * Índice de secciones de un formulario (patrón Formulario, mockup 03): columna lateral con el nombre de cada sección.
 * Marca la sección visible y lleva a cada una al seleccionarla. Va dentro de `.form-indice`, junto al formulario; en
 * pantallas angostas se oculta y las secciones se recorren en orden.
 *
 * <div class="form-indice">
 *   <app-indice-secciones [secciones]="secciones" />
 *   <form>…<app-panel id="datos-generales" titulo="Datos generales" variante="seccion">…</app-panel>…</form>
 * </div>
 */
@Component({
  selector: 'app-indice-secciones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'indice-secciones' },
  template: `
    <nav [attr.aria-label]="etiqueta()">
      <ul class="indice-secciones__lista">
        @for (seccion of secciones(); track seccion.id) {
          <li>
            <a
              class="indice-secciones__enlace"
              [href]="'#' + seccion.id"
              [attr.aria-current]="seccion.id === activa() ? 'location' : null"
              (click)="ir($event, seccion.id)"
              >{{ seccion.etiqueta }}</a
            >
          </li>
        }
      </ul>
    </nav>
  `,
})
export class IndiceSecciones {
  readonly secciones = input.required<SeccionIndice[]>();
  readonly etiqueta = input('Secciones del formulario');

  private readonly visible = signal<string | null>(null);
  /** Sección marcada: la que se está leyendo o, al inicio, la primera. */
  protected readonly activa = computed(() => this.visible() ?? this.secciones()[0]?.id ?? null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      let pendiente = 0;
      // El desplazamiento puede ser de la ventana o del contenedor del shell: se escucha en captura
      const alDesplazar = (evento: Event) => {
        cancelAnimationFrame(pendiente);
        pendiente = requestAnimationFrame(() => this.actualizar(evento.target));
      };
      document.addEventListener('scroll', alDesplazar, { capture: true, passive: true });
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(pendiente);
        document.removeEventListener('scroll', alDesplazar, { capture: true });
      });
    });
  }

  protected ir(evento: Event, id: string): void {
    const elemento = document.getElementById(id);
    if (!elemento) return;
    evento.preventDefault();
    const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    elemento.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
    this.visible.set(id);
  }

  /**
   * La sección activa es la última cuyo título ya pasó el tercio superior de la pantalla. Al llegar al final del
   * contenido es la última, aunque su título no llegue arriba.
   */
  private actualizar(origen: EventTarget | null): void {
    const ids = this.secciones().map((s) => s.id);
    const contenedor =
      origen instanceof Element ? origen : (document.scrollingElement ?? document.documentElement);
    const alFinal = contenedor.scrollHeight - contenedor.scrollTop - contenedor.clientHeight < 2;
    if (alFinal && contenedor.scrollTop > 0) {
      this.visible.set(ids.at(-1) ?? null);
      return;
    }
    const limite = window.innerHeight / 3;
    let activa = ids[0] ?? null;
    for (const id of ids) {
      const elemento = document.getElementById(id);
      if (elemento && elemento.getBoundingClientRect().top <= limite) activa = id;
    }
    this.visible.set(activa);
  }
}
