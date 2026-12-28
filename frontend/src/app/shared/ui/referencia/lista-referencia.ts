import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  TemplateRef,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, map } from 'rxjs';
import { Boton } from '../boton/boton';
import { InputCampo } from '../campo/campo';
import { EstadoVacio, Sello } from '../estados/estados';
import { Icono } from '../icono/icono';
import { ColumnaTabla } from '../tabla/tabla';
import { FichasReferencia } from './ficha-modal';
import {
  ClaveReferencia,
  FuenteReferencia,
  cantidadActivos,
  cantidadDe,
  descripcionPorDefecto,
} from './referencia';

/** Espera entre la última tecla y la búsqueda. */
export const ESPERA_BUSQUEDA_REFERENCIA_MS = 300;
/** Mayor tamaño de página que acepta la API: la lista sin paginación pide esa cantidad. */
const TAMANIO_SIN_PAGINAR = 100;
const TAMANIO_PAGINA = 8;
const TELEFONO = '(max-width: 639px)';
const NUMERO = new Intl.NumberFormat('es-AR');

let siguienteId = 0;

export interface DatosListaReferencia<T> {
  fuente: FuenteReferencia<T>;
  idTitulo: string;
  /** Texto escrito en el campo al abrir la lista. */
  busqueda: string;
  /** Registro elegido en el campo: queda activo si figura en la lista. */
  activa: ClaveReferencia | null;
  /** Registros ya elegidos en un selector múltiple: se muestran deshabilitados. */
  elegidas: readonly ClaveReferencia[];
  /** Sello de los registros ya elegidos. */
  selloElegida: string;
  filtros: TemplateRef<unknown> | null;
  /** Cantidad de registros activos, si quien abre la lista ya la conoce. */
  totalGeneral: number | null;
}

/**
 * Lista completa de un selector de referencia (mockups 30, 31 y 38): búsqueda, filtros propios del formulario, grilla
 * compacta con encabezado fijo y paginación del servidor cuando el maestro la necesita. Solo ofrece registros activos;
 * los que una regla impide elegir se muestran deshabilitados, con un sello. Doble clic o Intro eligen; Escape cierra.
 * En teléfono ocupa la pantalla completa, como lista con «Ver» por fila. Cierra con el registro elegido.
 */
@Component({
  selector: 'app-lista-referencia',
  imports: [NgTemplateOutlet, Boton, InputCampo, EstadoVacio, Icono, Sello],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'modal modal--referencia', '[class.modal--amplia]': 'fuente.amplia' },
  templateUrl: './lista-referencia.html',
})
export class ListaReferencia<T> {
  protected readonly datos = inject<DatosListaReferencia<T>>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<T>>(DialogRef);
  private readonly fichas = inject(FichasReferencia);

  protected readonly fuente = this.datos.fuente;
  protected readonly nombre = this.fuente.nombre;
  protected readonly idGrilla = `lista-referencia-${++siguienteId}`;
  protected readonly descripcion = this.fuente.descripcion ?? descripcionPorDefecto(this.nombre);
  private readonly tamanio = this.fuente.paginada ? TAMANIO_PAGINA : TAMANIO_SIN_PAGINAR;

  protected readonly telefono = toSignal(
    inject(BreakpointObserver)
      .observe(TELEFONO)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  protected readonly q = signal(this.datos.busqueda);
  private readonly qBuscada = toSignal(
    toObservable(this.q).pipe(
      debounceTime(ESPERA_BUSQUEDA_REFERENCIA_MS),
      map((q) => q.trim()),
      distinctUntilChanged(),
    ),
    { initialValue: this.datos.busqueda.trim() },
  );
  /** Vuelve a la primera página cuando cambian los filtros del formulario. */
  protected readonly pagina = linkedSignal({
    source: () => this.fuente.filtros?.(),
    computation: () => 1,
  });

  protected readonly resultado = rxResource({
    params: () => ({
      q: this.qBuscada(),
      pagina: this.pagina(),
      filtros: this.fuente.filtros?.(),
    }),
    stream: ({ params }) =>
      this.fuente.buscar({ q: params.q, pagina: params.pagina, tamanio: this.tamanio }),
  });
  protected readonly registros = computed<readonly T[]>(() =>
    this.resultado.hasValue() ? this.resultado.value().datos : [],
  );

  /** Cantidad de registros activos sin la búsqueda, para «4 de 12 categorías activas coinciden». */
  private readonly consultaTotal = rxResource({
    params: () => (this.datos.totalGeneral === null && this.qBuscada() !== '' ? true : undefined),
    stream: () => this.fuente.buscar({ q: '', pagina: 1, tamanio: 1 }).pipe(map((p) => p.total)),
  });
  private readonly totalGeneral = computed<number | null>(() => {
    if (this.datos.totalGeneral !== null) return this.datos.totalGeneral;
    if (this.qBuscada() === '')
      return this.resultado.hasValue() ? this.resultado.value().total : null;
    return this.consultaTotal.hasValue() ? (this.consultaTotal.value() ?? null) : null;
  });

  private readonly elegidas = new Set(this.datos.elegidas);
  /** Clave de la fila activa elegida con el teclado o con un clic. */
  private readonly claveActiva = signal<ClaveReferencia | null>(this.datos.activa);

  protected readonly activa = computed<T | null>(() => {
    const elegibles = this.registros().filter((r) => this.motivo(r) === null);
    const clave = this.claveActiva();
    return elegibles.find((r) => this.fuente.clave(r) === clave) ?? elegibles[0] ?? null;
  });

  protected readonly verDisponible = computed(() => this.fichas.disponible(this.fuente.ficha));

  protected readonly totalPaginas = computed(() =>
    this.resultado.hasValue()
      ? Math.max(1, Math.ceil(this.resultado.value().total / this.tamanio))
      : 1,
  );

  protected readonly resumen = computed(() => {
    if (!this.resultado.hasValue()) return '';
    const { total, pagina } = this.resultado.value();
    const q = this.qBuscada();
    if (this.fuente.paginada && total > 0) {
      const desde = (pagina - 1) * this.tamanio + 1;
      const hasta = Math.min(pagina * this.tamanio, total);
      return `${NUMERO.format(desde)} a ${NUMERO.format(hasta)} de ${cantidadDe(total, this.nombre)}`;
    }
    let texto: string;
    if (!q) texto = cantidadActivos(total, this.nombre);
    else if (total === 0) {
      const ninguno = this.nombre.femenino ? 'Ninguna' : 'Ningún';
      const activo = this.nombre.femenino ? 'activa' : 'activo';
      texto = `${ninguno} ${this.nombre.singular} ${activo} coincide con «${q}».`;
    } else {
      const general = this.totalGeneral();
      const coinciden = total === 1 ? 'coincide' : 'coinciden';
      texto =
        general !== null
          ? `${NUMERO.format(total)} de ${cantidadActivos(general, this.nombre)} ${coinciden} con «${q}».`
          : `${cantidadActivos(total, this.nombre)} ${coinciden} con «${q}».`;
    }
    if (total > this.tamanio)
      texto += ` Se muestran los primeros ${NUMERO.format(this.tamanio)}: ajustar la búsqueda.`;
    return texto;
  });

  protected columnaSello(): ColumnaTabla<T> | undefined {
    return this.fuente.columnas.find((c) => c.principal) ?? this.fuente.columnas[0];
  }

  protected valor(columna: ColumnaTabla<T>, registro: T): string {
    const valor = columna.valor?.(registro);
    return valor === null || valor === undefined || valor === '' ? '—' : String(valor);
  }

  /** Dato secundario de cada fila en teléfono: la segunda columna. */
  protected secundario(registro: T): string | null {
    const columna = this.fuente.columnas[1];
    const valor = columna?.valor?.(registro);
    return valor === null || valor === undefined || valor === '' ? null : String(valor);
  }

  protected clave(registro: T): ClaveReferencia {
    return this.fuente.clave(registro);
  }

  protected idFila(registro: T): string {
    return `${this.idGrilla}-${this.fuente.clave(registro)}`;
  }

  /** Por qué no se puede elegir el registro, o null si se puede. */
  protected motivo(registro: T): string | null {
    if (this.elegidas.has(this.fuente.clave(registro))) return this.datos.selloElegida;
    return this.fuente.noElegible?.(registro) ?? null;
  }

  protected esActiva(registro: T): boolean {
    const activa = this.activa();
    return activa !== null && this.fuente.clave(activa) === this.fuente.clave(registro);
  }

  protected escribir(evento: Event): void {
    this.q.set((evento.target as HTMLInputElement).value);
    this.pagina.set(1);
  }

  protected irA(pagina: number): void {
    this.pagina.set(Math.min(Math.max(1, pagina), this.totalPaginas()));
  }

  protected activar(registro: T): void {
    if (this.motivo(registro) !== null) return;
    this.claveActiva.set(this.fuente.clave(registro));
  }

  /** Flechas para recorrer las filas que se pueden elegir; Intro elige la activa. */
  protected teclado(evento: KeyboardEvent): void {
    const elegibles = this.registros().filter((r) => this.motivo(r) === null);
    const activa = this.activa();
    const actual = activa ? elegibles.indexOf(activa) : -1;
    let siguiente: T | undefined;
    switch (evento.key) {
      case 'ArrowDown':
        siguiente = elegibles[Math.min(actual + 1, elegibles.length - 1)];
        break;
      case 'ArrowUp':
        siguiente = elegibles[Math.max(actual - 1, 0)];
        break;
      case 'Enter':
        evento.preventDefault();
        this.seleccionar(activa);
        return;
      default:
        return;
    }
    evento.preventDefault();
    if (!siguiente) return;
    this.claveActiva.set(this.fuente.clave(siguiente));
    document.getElementById(this.idFila(siguiente))?.scrollIntoView?.({ block: 'nearest' });
  }

  protected seleccionar(registro: T | null): void {
    if (registro === null || this.motivo(registro) !== null) return;
    this.ref.close(registro);
  }

  protected ver(registro: T | null, evento?: Event): void {
    evento?.stopPropagation();
    if (registro === null || !this.fuente.ficha) return;
    void this.fichas.abrir(this.fuente.ficha, this.fuente.clave(registro));
  }
}
