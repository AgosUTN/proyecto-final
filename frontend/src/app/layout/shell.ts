import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterOutlet } from '@angular/router';
import { Boton, DialogoService, Icono, Toasts } from '@shared/ui';
import { map } from 'rxjs';
import { Breadcrumbs } from './breadcrumbs';
import { Sidebar } from './sidebar';

/** Desde 960 px (breakpoint `md` de `styles/_mixins.scss`) la navegación lateral es fija. */
const ESCRITORIO = '(min-width: 960px)';

/** Clave de localStorage con la preferencia de la navegación lateral en escritorio. */
export const CLAVE_NAVEGACION = 'shell:navegacion-lateral';

function leerNavegacionVisible(): boolean {
  try {
    return localStorage.getItem(CLAVE_NAVEGACION) !== 'oculta';
  } catch {
    return true;
  }
}

/**
 * Layout principal: navegación lateral, barra superior con migas y contenido.
 * En escritorio el botón de menú oculta o muestra la navegación lateral fija, y la preferencia se recuerda entre
 * visitas. El ancho que ocupa queda en `--ancho-lateral-efectivo` para los elementos fijos del contenido. Debajo de
 * 960 px la navegación se abre como drawer desde el mismo botón.
 */
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, Sidebar, Breadcrumbs, Toasts, Boton, Icono],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.shell--lateral-oculto]': '!navegacionVisible()',
    '[style.--ancho-lateral-efectivo]': 'anchoLateral()',
  },
  styleUrl: './shell.scss',
  template: `
    <a class="saltar-contenido" href="#contenido">Ir al contenido</a>
    <div id="navegacion-lateral" class="shell__lateral"><app-sidebar /></div>
    <div class="shell__cuerpo">
      <header class="shell__barra">
        <button
          class="shell__menu"
          appBoton="neutro"
          soloIcono
          type="button"
          [attr.aria-label]="etiquetaMenu()"
          [attr.aria-expanded]="esEscritorio() ? navegacionVisible() : null"
          [attr.aria-controls]="esEscritorio() ? 'navegacion-lateral' : null"
          (click)="alternarMenu()"
        >
          <app-icono nombre="menu" [tamanio]="20" />
        </button>
        <app-breadcrumbs />
      </header>
      <main id="contenido" class="shell__contenido" tabindex="-1">
        <router-outlet />
      </main>
    </div>
    <app-toasts />
  `,
})
export class Shell {
  private readonly dialogo = inject(DialogoService);

  protected readonly esEscritorio = toSignal(
    inject(BreakpointObserver)
      .observe(ESCRITORIO)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  private readonly _navegacionVisible = signal(leerNavegacionVisible());
  /** Si la navegación lateral fija se muestra en escritorio. */
  readonly navegacionVisible = this._navegacionVisible.asReadonly();

  /**
   * Ancho que ocupa la navegación lateral fija, para los elementos fijos del contenido (barra de acciones de los
   * formularios): 0 con la navegación oculta y debajo de 960 px, donde se abre como drawer.
   */
  readonly anchoLateral = computed(() =>
    this.esEscritorio() && this.navegacionVisible() ? 'var(--ancho-lateral)' : '0px',
  );

  protected readonly etiquetaMenu = computed(() => {
    if (!this.esEscritorio()) return 'Abrir menú';
    return this.navegacionVisible() ? 'Ocultar menú' : 'Mostrar menú';
  });

  protected alternarMenu(): void {
    if (!this.esEscritorio()) {
      this.dialogo.abrirDrawer(Sidebar, { lado: 'izq', etiqueta: 'Menú de navegación' });
      return;
    }
    const visible = !this._navegacionVisible();
    this._navegacionVisible.set(visible);
    try {
      localStorage.setItem(CLAVE_NAVEGACION, visible ? 'visible' : 'oculta');
    } catch {
      // Sin almacenamiento disponible, la preferencia rige solo durante la visita.
    }
  }
}
