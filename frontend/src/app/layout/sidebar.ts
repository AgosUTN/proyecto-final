import { DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
  Signal,
  computed,
  effect,
  inject,
  isDevMode,
  runInInjectionContext,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { ContadorNav, FEATURES, GrupoNav, NavItem } from '@core/navigation/feature.types';
import { buscarEnMenu, construirMenu, opcionActiva } from '@core/navigation/navegacion';
import { NOMBRE_APP } from '@core/navigation/titulo.strategy';
import { NgTemplateOutlet } from '@angular/common';
import { Boton, Icono, Tecla } from '@shared/ui';
import { filter, map } from 'rxjs';
import { MenuEstado } from './menu-estado';

/** Partes de una etiqueta, con la que coincide con la búsqueda marcada. */
interface ParteEtiqueta {
  texto: string;
  marcada: boolean;
}

/**
 * Navegación lateral. Clara (tono vidrio) y sin íconos decorativos (design-system.md, «Rutas, menú y migas»).
 * Arriba, el buscador del menú y los ítems frecuentes; después, los grupos en orden alfabético, que se despliegan y se
 * pliegan. Los ítems salen del registro de features y se filtran por los permisos del usuario. Al pie, el bloque del
 * usuario, que lleva a su perfil, con la acción de cerrar sesión. Se usa fija en escritorio y como drawer en pantallas
 * menores a 960 px.
 */
@Component({
  selector: 'app-sidebar',
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive, Boton, Icono, Tecla],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.drawer]': 'enDrawer',
    '(document:keydown)': 'atajo($event)',
  },
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly features = inject(FEATURES);
  private readonly estado = inject(MenuEstado);

  protected readonly nombre = NOMBRE_APP;
  protected readonly usuario = this.auth.usuario;
  protected readonly menu = computed(() => construirMenu(this.features, (p) => this.auth.puede(p)));

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** Ítem de la página actual, también en sus páginas internas (detalle, edición). */
  protected readonly activa = computed(() => opcionActiva(this.menu(), this.url()));

  protected readonly busqueda = signal('');
  protected readonly resultados = computed(() => buscarEnMenu(this.menu(), this.busqueda()));
  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');
  private readonly listaResultados = viewChild<ElementRef<HTMLElement>>('resultadosLista');

  /** Avisos de los ítems visibles, por ruta. */
  private readonly inyector = inject(EnvironmentInjector);
  private readonly contadores = computed(
    () =>
      new Map<string, Signal<ContadorNav | null>>(
        this.menu()
          .flatMap((grupo) => grupo.items)
          .flatMap(({ ruta, contador }) =>
            contador
              ? [[ruta, untracked(() => runInInjectionContext(this.inyector, contador))] as const]
              : [],
          ),
      ),
  );
  protected readonly desarrollo = isDevMode();
  protected readonly drawer = inject(DialogRef, { optional: true });
  protected readonly enDrawer = this.drawer !== null;
  protected readonly cerrando = signal(false);

  constructor() {
    // Al llegar a una página, su grupo se abre para que la opción activa quede a la vista.
    effect(() => {
      const grupo = this.activa()?.grupo;
      if (grupo) untracked(() => this.estado.abrir(grupo));
    });
  }

  protected contadorDe(item: NavItem): ContadorNav | null {
    return this.contadores().get(item.ruta)?.() ?? null;
  }

  /** Suma de los avisos de un grupo, que se muestra mientras está plegado. */
  protected contadorDeGrupo(items: NavItem[]): ContadorNav | null {
    const avisos = items.map((i) => this.contadorDe(i)).filter((c): c is ContadorNav => c !== null);
    if (avisos.length === 0) return null;
    return {
      cantidad: avisos.reduce((total, c) => total + c.cantidad, 0),
      descripcion: avisos.map((c) => c.descripcion).join('; '),
      tono: avisos.some((c) => c.tono === 'error') ? 'error' : 'adv',
    };
  }

  protected grupoAbierto(grupo: GrupoNav): boolean {
    return this.estado.abiertos().has(grupo);
  }

  protected alternar(grupo: GrupoNav): void {
    this.estado.alternar(grupo);
  }

  protected esActiva(item: NavItem): boolean {
    return this.activa()?.ruta === item.ruta;
  }

  protected partes(etiqueta: string, tramo: readonly [number, number] | null): ParteEtiqueta[] {
    if (!tramo) return [{ texto: etiqueta, marcada: false }];
    const [inicio, fin] = tramo;
    return [
      { texto: etiqueta.slice(0, inicio), marcada: false },
      { texto: etiqueta.slice(inicio, fin), marcada: true },
      { texto: etiqueta.slice(fin), marcada: false },
    ].filter((p) => p.texto);
  }

  /** «/» enfoca el buscador del menú cuando el foco no está en un campo y el menú está a la vista. */
  protected atajo(evento: KeyboardEvent): void {
    if (evento.key !== '/' || evento.ctrlKey || evento.metaKey || evento.altKey) return;
    if (evento.defaultPrevented || this.enCampo(evento.target)) return;
    const campo = this.campo().nativeElement;
    if (typeof campo.checkVisibility === 'function' && !campo.checkVisibility({ visibilityProperty: true })) {
      return;
    }
    evento.preventDefault();
    campo.focus();
  }

  protected teclaEnBuscador(evento: KeyboardEvent): void {
    if (evento.key === 'Escape') {
      // El mostrador quita la última línea con Esc: el evento no sale del buscador.
      evento.preventDefault();
      evento.stopPropagation();
      if (this.busqueda()) this.busqueda.set('');
      else this.campo().nativeElement.blur();
    } else if (evento.key === 'ArrowDown' && this.resultados().length > 0) {
      evento.preventDefault();
      this.enlacesResultado()[0]?.focus();
    } else if (evento.key === 'Enter' && this.resultados().length > 0) {
      evento.preventDefault();
      void this.abrirResultado(this.resultados()[0].item);
    }
  }

  /** Flechas entre los resultados; Esc vuelve al buscador. */
  protected teclaEnResultados(evento: KeyboardEvent): void {
    const enlaces = this.enlacesResultado();
    const actual = enlaces.indexOf(evento.target as HTMLElement);
    if (actual < 0) return;
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      const siguiente = actual + (evento.key === 'ArrowDown' ? 1 : -1);
      if (siguiente < 0) this.campo().nativeElement.focus();
      else enlaces[Math.min(siguiente, enlaces.length - 1)].focus();
    } else if (evento.key === 'Escape') {
      evento.preventDefault();
      evento.stopPropagation();
      this.campo().nativeElement.focus();
    }
  }

  protected async abrirResultado(item: NavItem): Promise<void> {
    this.busqueda.set('');
    this.drawer?.close();
    await this.router.navigateByUrl(item.ruta);
  }

  protected alElegirResultado(): void {
    this.busqueda.set('');
    this.drawer?.close();
  }

  protected async cerrarSesion(): Promise<void> {
    this.cerrando.set(true);
    try {
      await this.auth.cerrarSesion();
    } finally {
      this.cerrando.set(false);
      this.drawer?.close();
      await this.router.navigate(['/login']);
    }
  }

  private enlacesResultado(): HTMLElement[] {
    return Array.from(this.listaResultados()?.nativeElement.querySelectorAll('a') ?? []);
  }

  private enCampo(destino: EventTarget | null): boolean {
    return (
      destino instanceof HTMLElement &&
      (destino.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(destino.tagName))
    );
  }
}
