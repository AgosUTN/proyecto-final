import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  TemplateRef,
  booleanAttribute,
  computed,
  contentChild,
  contentChildren,
  inject,
  input,
  model,
} from '@angular/core';
import { Icono } from '../icono/icono';
import { EstadoVacio } from '../estados/estados';

export type ClaveFila = string | number;

export interface ColumnaTabla<T> {
  /** Identificador de la columna; también es la clave de orden que se emite. */
  clave: string;
  encabezado: string;
  /** 'fin' para cifras: alinea a la derecha con dígitos tabulares. */
  alinear?: 'inicio' | 'fin';
  ordenable?: boolean;
  /** Columna que identifica la fila. En pantallas angostas pasa a ser el título del ítem. */
  principal?: boolean;
  ancho?: string;
  /** Dato complementario: en pantallas angostas, donde las filas se apilan, no se muestra. */
  secundaria?: boolean;
  /**
   * Dato que no se muestra en tablet (de 640 a 959 px), para que la tabla entre en el ancho. En teléfono, donde las filas
   * se apilan, rige `secundaria`.
   */
  ocultaEnTablet?: boolean;
  /** Valor por defecto de la celda cuando no hay template con appCelda. */
  valor?: (fila: T) => string | number | null | undefined;
}

export interface OrdenTabla {
  clave: string;
  direccion: 'asc' | 'desc';
}

export interface ContextoCelda<T> {
  $implicit: T;
  fila: T;
}

/** Contexto de una celda de la fila de grupo: la primera fila del grupo y todas las de la página. */
export interface ContextoGrupo<T> {
  $implicit: T;
  filas: T[];
}

interface ItemTabla<T> {
  fila: T;
  clave: ClaveFila;
  /** Filas del grupo que empieza en esta fila; `null` si la fila continúa un grupo o no hay agrupación. */
  grupo: T[] | null;
}

/**
 * Template de celda para una columna.
 * <ng-template appCelda="producto" let-p>
 *   <span class="celda-principal">{{ p.nombre }}</span>
 *   <span class="celda-secundaria num">SKU {{ p.sku }}</span>
 * </ng-template>
 */
@Directive({ selector: 'ng-template[appCelda]' })
export class CeldaTabla {
  readonly clave = input.required<string>({ alias: 'appCelda' });
  readonly template = inject<TemplateRef<ContextoCelda<unknown>>>(TemplateRef);
}

/**
 * Template de celda de la fila de grupo para una columna, con la tabla agrupada (`grupoFila`).
 * <ng-template appCeldaGrupo="disponible" let-f let-filas="filas">{{ f.totalProducto }}</ng-template>
 */
@Directive({ selector: 'ng-template[appCeldaGrupo]' })
export class CeldaGrupo {
  readonly clave = input.required<string>({ alias: 'appCeldaGrupo' });
  readonly template = inject<TemplateRef<ContextoGrupo<unknown>>>(TemplateRef);
}

/** Template del menú de acciones por fila (última columna). */
@Directive({ selector: 'ng-template[appAccionesFila]' })
export class AccionesFila {
  readonly template = inject<TemplateRef<ContextoCelda<unknown>>>(TemplateRef);
}

/**
 * Tabla única del ERP. Todos los módulos la usan con distintas columnas;
 * el diseño y el comportamiento son siempre los mismos.
 *
 * - Orden: el encabezado alterna asc/desc y emite (ordenChange). El orden lo aplica la API.
 * - Selección: [(seleccion)] con las claves seleccionadas; muestra la barra [tabla-masiva].
 * - Fila activa: con `activable`, [(activa)] es la fila cuyo detalle se muestra al lado (listado con detalle). Se
 *   activa con un clic o con Intro y Espacio; los botones, enlaces y casillas de la fila conservan su acción.
 * - Agrupación: con `grupoFila`, las filas consecutivas con la misma clave van debajo de una fila de grupo, que no se
 *   selecciona ni se activa y muestra en cada columna su template `appCeldaGrupo` (por ejemplo, el producto y sus
 *   variantes). La agrupación es de la página: el orden que define los grupos lo aplica la API.
 * - Estados: cargando (skeleton), vacío ([tabla-vacia] o mensaje por defecto).
 * - Slots: [tabla-herramientas] (búsqueda y filtros), [tabla-masiva], [tabla-vacia], [tabla-pie].
 * - En pantallas angostas las filas se apilan como lista (no se achica la tabla).
 */
@Component({
  selector: 'app-tabla',
  imports: [NgTemplateOutlet, Icono, EstadoVacio],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'panel', style: 'display: block' },
  templateUrl: './tabla.html',
})
export class Tabla<T> {
  readonly columnas = input.required<ColumnaTabla<T>[]>();
  readonly filas = input.required<readonly T[]>();
  /** Clave única de cada fila (para track y selección). */
  readonly claveFila = input.required<(fila: T) => ClaveFila>();
  /** Texto con el que se anuncia cada fila al seleccionarla ("Seleccionar Termo de acero 1 L"). */
  readonly descripcionFila = input<(fila: T) => string>((f) => String(this.claveFila()(f)));
  /** Descripción de la tabla para lectores de pantalla. */
  readonly etiqueta = input.required<string>();

  readonly cargando = input(false, { transform: booleanAttribute });
  readonly seleccionable = input(false, { transform: booleanAttribute });
  readonly densidad = input<'comoda' | 'compacta'>('comoda');
  /** En teléfono, los datos de cada fila apilada van en dos columnas. Para listados; no para filas editables. */
  readonly enPares = input(false, { transform: booleanAttribute });

  readonly seleccion = model<ClaveFila[]>([]);
  readonly activable = input(false, { transform: booleanAttribute });
  readonly activa = model<ClaveFila | null>(null);
  readonly orden = model<OrdenTabla | null>(null);
  /** Clave del grupo de cada fila; sin valor, la tabla no agrupa. */
  readonly grupoFila = input<((fila: T) => ClaveFila) | null>(null);

  private readonly celdas = contentChildren(CeldaTabla);
  private readonly celdasGrupo = contentChildren(CeldaGrupo);
  protected readonly accionesFila = contentChild(AccionesFila);
  protected readonly filasSkeleton = [1, 2, 3, 4, 5];

  private readonly templates = computed(
    () => new Map(this.celdas().map((c) => [c.clave(), c.template] as const)),
  );

  private readonly templatesGrupo = computed(
    () => new Map(this.celdasGrupo().map((c) => [c.clave(), c.template] as const)),
  );

  /** Filas en orden, con el grupo que empieza en cada una. */
  protected readonly items = computed<ItemTabla<T>[]>(() => {
    const filas = this.filas();
    const claveFila = this.claveFila();
    const grupoDe = this.grupoFila();
    if (!grupoDe) return filas.map((fila) => ({ fila, clave: claveFila(fila), grupo: null }));
    const items: ItemTabla<T>[] = [];
    let claveGrupo: ClaveFila | undefined;
    let filasGrupo: T[] = [];
    for (const fila of filas) {
      const clave = grupoDe(fila);
      if (items.length > 0 && clave === claveGrupo) {
        filasGrupo.push(fila);
        items.push({ fila, clave: claveFila(fila), grupo: null });
      } else {
        claveGrupo = clave;
        filasGrupo = [fila];
        items.push({ fila, clave: claveFila(fila), grupo: filasGrupo });
      }
    }
    return items;
  });

  protected readonly totalColumnas = computed(
    () => this.columnas().length + (this.seleccionable() ? 1 : 0) + (this.accionesFila() ? 1 : 0),
  );

  private readonly clavesPagina = computed(() => this.filas().map((f) => this.claveFila()(f)));

  protected readonly todasSeleccionadas = computed(() => {
    const claves = this.clavesPagina();
    const sel = new Set(this.seleccion());
    return claves.length > 0 && claves.every((c) => sel.has(c));
  });

  protected readonly algunasSeleccionadas = computed(() => {
    const sel = new Set(this.seleccion());
    return !this.todasSeleccionadas() && this.clavesPagina().some((c) => sel.has(c));
  });

  protected templateDe(clave: string): TemplateRef<ContextoCelda<unknown>> | null {
    return this.templates().get(clave) ?? null;
  }

  protected templateGrupoDe(clave: string): TemplateRef<ContextoGrupo<unknown>> | null {
    return this.templatesGrupo().get(clave) ?? null;
  }

  protected estaSeleccionada(fila: T): boolean {
    return this.seleccion().includes(this.claveFila()(fila));
  }

  protected esActiva(fila: T): boolean {
    return this.activable() && this.activa() === this.claveFila()(fila);
  }

  /** Activa la fila, salvo que el clic o la tecla sean de un control propio de la fila. */
  protected activar(fila: T, evento: Event): void {
    if (!this.activable()) return;
    const objetivo = evento.target as HTMLElement | null;
    if (objetivo?.closest('button, a, input, label, select, textarea')) return;
    if (evento instanceof KeyboardEvent) evento.preventDefault();
    this.activa.set(this.claveFila()(fila));
  }

  protected alternar(fila: T): void {
    const clave = this.claveFila()(fila);
    this.seleccion.update((sel) =>
      sel.includes(clave) ? sel.filter((c) => c !== clave) : [...sel, clave],
    );
  }

  protected alternarTodas(): void {
    const pagina = new Set(this.clavesPagina());
    this.seleccion.update((sel) =>
      this.todasSeleccionadas()
        ? sel.filter((c) => !pagina.has(c))
        : [...new Set([...sel, ...pagina])],
    );
  }

  protected ordenar(clave: string): void {
    const actual = this.orden();
    const direccion = actual?.clave === clave && actual.direccion === 'asc' ? 'desc' : 'asc';
    this.orden.set({ clave, direccion });
  }

  protected ariaOrden(clave: string): 'ascending' | 'descending' | null {
    const o = this.orden();
    if (o?.clave !== clave) return null;
    return o.direccion === 'asc' ? 'ascending' : 'descending';
  }

  protected iconoOrden(clave: string) {
    const o = this.orden();
    if (o?.clave !== clave) return 'ordenar' as const;
    return o.direccion === 'asc' ? ('flecha-arriba' as const) : ('flecha-abajo' as const);
  }
}
