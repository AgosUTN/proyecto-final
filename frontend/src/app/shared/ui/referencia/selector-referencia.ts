import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  booleanAttribute,
  computed,
  contentChild,
  effect,
  forwardRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { map, switchMap, timer } from 'rxjs';
import { Campo, InputCampo } from '../campo/campo';
import { DialogoService } from '../dialogo/dialogo';
import { Sello } from '../estados/estados';
import { Icono } from '../icono/icono';
import { FichasReferencia } from './ficha-modal';
import {
  DatosListaReferencia,
  ESPERA_BUSQUEDA_REFERENCIA_MS,
  ListaReferencia,
} from './lista-referencia';
import {
  ClaveReferencia,
  DENTRO_DE_FICHA,
  FiltrosReferencia,
  FuenteReferencia,
  cantidadDe,
  resaltar,
} from './referencia';

/** Sugerencias del autocompletado: el resto queda en la lista completa (design-system.md). */
const MAXIMO_SUGERENCIAS = 5;
const MAXIMO_API = 100;

const POSICIONES: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
];

let siguienteId = 0;

/**
 * Selector de referencia (mockups 29, 31, 34 y 38): el campo de un formulario que elige un registro de otra entidad.
 * Lleva su propia etiqueta, para ubicar «Ver» junto a ella.
 *
 * - Autocompletado (combobox ARIA): busca por código o por nombre con `buscar` de la fuente y muestra hasta cinco
 *   coincidencias, con lo escrito resaltado; al pie, «Abrir la lista completa» con la cantidad total.
 * - Lupa dentro del control: abre la lista completa en un modal (`ListaReferencia`).
 * - «Ver»: con un valor elegido y permiso para la entidad, abre la ficha del registro en solo lectura. Dentro de una
 *   ficha no se ofrece (un solo nivel).
 * - `multiple`: cada elegido se agrega como chip debajo; el nombre del chip abre su ficha y la cruz lo quita.
 * - `tamanio="sm"` para filas de líneas: debajo del campo, el código del registro. `etiquetaOculta` no deja fila de
 *   etiqueta. Solo lectura (`soloLectura` o el control deshabilitado): sin lupa, conserva «Ver».
 *
 * El valor del control es la clave del registro (`multiple`: la lista de claves). Para mostrar el nombre de un valor
 * que llega del formulario (edición), el registro se informa en `actual`.
 *
 * <app-selector-referencia etiqueta="Categoría" obligatorio formControlName="categoriaId"
 *   [fuente]="categorias" [actual]="categoriaActual()" [error]="errorDe('categoriaId')" />
 */
@Component({
  selector: 'app-selector-referencia',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, Campo, InputCampo, Icono, Sello],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SelectorReferencia),
      multi: true,
    },
  ],
  host: {
    class: 'selector-referencia',
    '[class.selector-referencia--sm]': "tamanio() === 'sm'",
  },
  templateUrl: './selector-referencia.html',
})
export class SelectorReferencia<T> implements ControlValueAccessor {
  private readonly fichas = inject(FichasReferencia);
  private readonly dialogo = inject(DialogoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dentroDeFicha = inject(DENTRO_DE_FICHA, { optional: true }) ?? false;

  readonly fuente = input.required<FuenteReferencia<T>>();
  readonly etiqueta = input.required<string>();
  readonly obligatorio = input(false, { transform: booleanAttribute });
  readonly ayuda = input<string | null>(null);
  readonly error = input<string | null>(null);
  readonly etiquetaOculta = input(false, { transform: booleanAttribute });
  /** Por defecto, «Buscar <entidad>». */
  readonly placeholder = input<string | null>(null);
  readonly tamanio = input<'md' | 'sm'>('md');
  readonly multiple = input(false, { transform: booleanAttribute });
  /** Cantidad máxima de elegidos con `multiple`. */
  readonly maximo = input<number | null>(null);
  /** Sello de los ya elegidos en la lista completa, con `multiple`. */
  readonly selloElegido = input('Elegido');
  /** Registro o registros del valor actual, para mostrar su nombre (edición). */
  readonly actual = input<T | readonly T[] | null>(null);
  readonly soloLectura = input(false, { transform: booleanAttribute });

  readonly seleccion = output<T>();

  private readonly filtros = contentChild(FiltrosReferencia);
  private readonly entrada = viewChild.required<ElementRef<HTMLInputElement>>('entrada');

  protected readonly idLista = `selector-referencia-${++siguienteId}`;
  protected readonly posiciones = POSICIONES;
  protected readonly resaltar = resaltar;

  protected readonly texto = signal('');
  protected readonly abierto = signal(false);
  protected readonly activa = signal(-1);
  private readonly deshabilitado = signal(false);
  protected readonly valor = signal<ClaveReferencia | null>(null);
  protected readonly valores = signal<readonly ClaveReferencia[]>([]);
  /** Registros conocidos por clave: los elegidos y los informados en `actual`. */
  private readonly conocidos = signal<ReadonlyMap<ClaveReferencia, T>>(new Map());
  private readonly totalGeneral = signal<number | null>(null);
  private pidiendoTotal = false;

  /** Texto buscado; null mientras no hay búsqueda. */
  protected readonly busqueda = signal<string | null>(null);
  protected readonly sugerencias = rxResource({
    params: () => {
      const q = this.busqueda();
      return q === null ? undefined : { q, excluir: this.multiple() ? this.valores().length : 0 };
    },
    stream: ({ params }) =>
      timer(ESPERA_BUSQUEDA_REFERENCIA_MS).pipe(
        switchMap(() =>
          this.fuente().buscar({
            q: params.q,
            pagina: 1,
            tamanio: Math.min(MAXIMO_API, MAXIMO_SUGERENCIAS + params.excluir),
          }),
        ),
      ),
  });

  /** Hasta cinco coincidencias; con `multiple`, sin las ya elegidas. */
  protected readonly opciones = computed<readonly T[]>(() => {
    if (!this.sugerencias.hasValue()) return [];
    const elegidas = new Set(this.multiple() ? this.valores() : []);
    return this.sugerencias
      .value()
      .datos.filter((r) => !elegidas.has(this.fuente().clave(r)))
      .slice(0, MAXIMO_SUGERENCIAS);
  });

  protected readonly nombre = computed(() => this.fuente().nombre);
  protected readonly lleno = computed(() => {
    const maximo = this.maximo();
    return this.multiple() && maximo !== null && this.valores().length >= maximo;
  });
  /** Sin lupa ni autocompletado. */
  protected readonly bloqueado = computed(() => this.soloLectura() || this.deshabilitado());
  protected readonly textoPlaceholder = computed(() => {
    const maximo = this.maximo();
    if (this.lleno() && maximo !== null)
      return `Se alcanzó el máximo de ${cantidadDe(maximo, this.nombre())}`;
    return this.placeholder() ?? `Buscar ${this.nombre().singular}`;
  });
  protected readonly pieLista = computed(() => {
    const total = this.totalGeneral();
    return total === null ? null : cantidadDe(total, this.nombre());
  });

  /** «Ver» y fichas de los chips: con ficha registrada, permiso y fuera de otra ficha. */
  protected readonly verPermitido = computed(
    () => !this.dentroDeFicha && this.fichas.disponible(this.fuente().ficha),
  );

  protected readonly etiquetaValor = computed(() => {
    const valor = this.valor();
    return valor === null ? null : this.etiquetaDe(valor);
  });

  protected readonly codigoValor = computed(() => {
    const valor = this.valor();
    const registro = valor === null ? undefined : this.conocidos().get(valor);
    return registro === undefined ? null : (this.fuente().codigo?.(registro) ?? null);
  });

  constructor() {
    // Los registros de `actual` se conocen por su clave, para mostrar su nombre
    effect(() => {
      const actual = this.actual();
      if (actual === null) return;
      untracked(() => this.conocer(Array.isArray(actual) ? actual : [actual as T]));
    });
    // Si el valor llega antes que su registro, el campo muestra el nombre en cuanto se conoce
    effect(() => {
      const etiqueta = this.etiquetaValor();
      if (etiqueta !== null && !untracked(this.texto)) untracked(() => this.texto.set(etiqueta));
    });
  }

  private alCambiar: (valor: ClaveReferencia | null | ClaveReferencia[]) => void = () => {};
  private alTocar: () => void = () => {};

  protected etiquetaDe(clave: ClaveReferencia): string | null {
    const registro = this.conocidos().get(clave);
    return registro === undefined ? null : this.fuente().etiqueta(registro);
  }

  protected codigoDe(registro: T): string | null {
    return this.fuente().codigo?.(registro) ?? null;
  }

  protected motivo(registro: T): string | null {
    return this.fuente().noElegible?.(registro) ?? null;
  }

  protected idOpcion(i: number): string {
    return `${this.idLista}-op-${i}`;
  }

  /** Índice del pie «Abrir la lista completa» entre las opciones navegables. */
  protected indicePie(): number {
    return this.sugerencias.isLoading() ? 0 : this.opciones().length;
  }

  private conocer(registros: readonly T[]): void {
    if (!registros.length) return;
    this.conocidos.update((mapa) => {
      const nuevo = new Map(mapa);
      for (const r of registros) nuevo.set(this.fuente().clave(r), r);
      return nuevo;
    });
  }

  private pedirTotal(): void {
    if (this.totalGeneral() !== null || this.pidiendoTotal) return;
    this.pidiendoTotal = true;
    this.fuente()
      .buscar({ q: '', pagina: 1, tamanio: 1 })
      .pipe(
        map((p) => p.total),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (total) => this.totalGeneral.set(total),
        error: () => (this.pidiendoTotal = false),
      });
  }

  protected abrir(q: string): void {
    if (this.bloqueado() || this.lleno()) return;
    this.busqueda.set(q.trim());
    this.abierto.set(true);
    this.pedirTotal();
  }

  protected cerrar(): void {
    this.abierto.set(false);
    this.activa.set(-1);
  }

  protected alSalir(): void {
    this.alTocar();
    this.cerrar();
    // Con un valor elegido, el campo vuelve a mostrar su nombre
    const etiqueta = this.etiquetaValor();
    if (etiqueta !== null) this.texto.set(etiqueta);
  }

  protected escribir(evento: Event): void {
    const texto = (evento.target as HTMLInputElement).value;
    this.texto.set(texto);
    this.activa.set(-1);
    if (!this.multiple() && this.valor() !== null) {
      this.valor.set(null);
      this.alCambiar(null);
    }
    this.abrir(texto);
  }

  protected teclado(evento: KeyboardEvent): void {
    const total = this.indicePie() + 1;
    switch (evento.key) {
      case 'ArrowDown':
        evento.preventDefault();
        if (!this.abierto()) {
          this.abrir(this.valor() === null ? this.texto() : '');
          return;
        }
        this.activa.update((i) => (i + 1) % total);
        break;
      case 'ArrowUp':
        evento.preventDefault();
        if (this.abierto()) this.activa.update((i) => (i <= 0 ? total - 1 : i - 1));
        break;
      case 'Enter': {
        const i = this.activa();
        if (!this.abierto() || i < 0) return;
        evento.preventDefault();
        if (i === this.indicePie()) this.abrirLista();
        else this.elegir(this.opciones()[i]);
        break;
      }
      case 'Escape':
        if (this.abierto()) {
          evento.preventDefault();
          this.cerrar();
        }
        break;
    }
  }

  /** Elige un registro de las sugerencias o de la lista completa. */
  elegir(registro: T): void {
    if (this.motivo(registro) !== null) return;
    const clave = this.fuente().clave(registro);
    this.conocer([registro]);
    if (this.multiple()) {
      if (this.valores().includes(clave) || this.lleno()) return;
      const valores = [...this.valores(), clave];
      this.valores.set(valores);
      this.alCambiar(valores);
      this.texto.set('');
    } else {
      this.valor.set(clave);
      this.texto.set(this.fuente().etiqueta(registro));
      this.alCambiar(clave);
    }
    this.busqueda.set(null);
    this.seleccion.emit(registro);
    this.alTocar();
    this.cerrar();
  }

  protected quitar(clave: ClaveReferencia): void {
    const valores = this.valores().filter((v) => v !== clave);
    this.valores.set(valores);
    this.alCambiar(valores);
    this.alTocar();
  }

  /** Abre la lista completa; al elegir un registro, lo asigna al campo y el foco vuelve a él. */
  abrirLista(): void {
    if (this.bloqueado() || this.lleno()) return;
    this.cerrar();
    const idTitulo = `${this.idLista}-titulo`;
    const datos: DatosListaReferencia<T> = {
      fuente: this.fuente(),
      idTitulo,
      busqueda: this.valor() === null ? this.texto() : '',
      activa: this.valor(),
      elegidas: this.multiple() ? this.valores() : [],
      selloElegida: this.selloElegido(),
      filtros: this.filtros()?.template ?? null,
      totalGeneral: this.totalGeneral(),
    };
    this.dialogo
      .abrirModal<ListaReferencia<T>, DatosListaReferencia<T>, T>(ListaReferencia, {
        data: datos,
        etiquetadoPor: idTitulo,
        devolverFoco: this.entrada().nativeElement,
      })
      .closed.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((registro) => {
        if (registro !== undefined) this.elegir(registro);
      });
  }

  protected ver(clave: ClaveReferencia): void {
    const ficha = this.fuente().ficha;
    if (ficha && this.verPermitido()) void this.fichas.abrir(ficha, clave);
  }

  // --- ControlValueAccessor -------------------------------------------------
  writeValue(valor: ClaveReferencia | readonly ClaveReferencia[] | null): void {
    // Una lista es el valor de un selector múltiple; una clave o null, el de uno simple (o un múltiple vacío)
    const lista = Array.isArray(valor);
    const clave = lista ? null : ((valor as ClaveReferencia | null) ?? null);
    this.valores.set(lista ? [...(valor as readonly ClaveReferencia[])] : []);
    this.valor.set(clave);
    this.texto.set(clave === null ? '' : (this.etiquetaDe(clave) ?? ''));
  }

  registerOnChange(fn: (valor: ClaveReferencia | null | ClaveReferencia[]) => void): void {
    this.alCambiar = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.alTocar = fn;
  }

  setDisabledState(deshabilitado: boolean): void {
    this.deshabilitado.set(deshabilitado);
  }
}
