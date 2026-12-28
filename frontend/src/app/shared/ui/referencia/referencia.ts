import { Directive, InjectionToken, Signal, TemplateRef, Type, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { Paginado } from '@shared/data-access/api.types';
import { Tono } from '../estados/estados';
import { ColumnaTabla } from '../tabla/tabla';

/** Clave de un registro de otra entidad: su id. */
export type ClaveReferencia = string | number;

/** Consulta que el selector y la lista completa hacen a la fuente. `q` vacío pide todos los registros. */
export interface ConsultaReferencia {
  q: string;
  pagina: number;
  tamanio: number;
}

/** Nombre de la entidad para los textos del selector: «Seleccionar categoría», «12 categorías activas». */
export interface NombreEntidad {
  /** En minúscula: «categoría». */
  singular: string;
  /** En minúscula: «categorías». */
  plural: string;
  /** Concordancia de «activa» o «activo», «ninguna» o «ningún». */
  femenino?: boolean;
}

/**
 * Fuente de un selector de referencia: qué entidad elige, cómo se busca y cómo se muestra cada registro. La define la
 * feature que usa el selector, con sus propias llamadas a la API; el selector no conoce la API.
 */
export interface FuenteReferencia<T> {
  nombre: NombreEntidad;
  clave: (registro: T) => ClaveReferencia;
  /** Texto del campo y de las sugerencias: «Cristalería › Copas». */
  etiqueta: (registro: T) => string;
  /** Código o dato que identifica al registro (SKU, CUIT): a la derecha de cada sugerencia y debajo del campo chico. */
  codigo?: (registro: T) => string | null;
  /** Columnas de la lista completa. La primera con `principal` lleva el sello de las filas que no se pueden elegir. */
  columnas: ColumnaTabla<T>[];
  /** Registros activos que coinciden con la consulta, por código o por nombre. */
  buscar: (consulta: ConsultaReferencia) => Observable<Paginado<T>>;
  /** Paginación del servidor en la lista completa. Sin ella, la lista pide hasta 100 registros. */
  paginada?: boolean;
  /** Lista completa ancha, para maestros con muchas columnas (variantes). */
  amplia?: boolean;
  /** Bajada de la lista completa: qué registros se ofrecen. Por defecto, «Categorías activas.». */
  descripcion?: string;
  /** Motivo por el que una regla del formulario impide elegir el registro («En la orden»), o null si se puede elegir. */
  noElegible?: (registro: T) => string | null;
  /** Estado de los filtros proyectados en la lista completa: al cambiar, la lista vuelve a buscar. */
  filtros?: Signal<unknown>;
  /** Clave de la ficha del registro en el registro de fichas (`proveedor`). Sin ella no se ofrece «Ver». */
  ficha?: string;
}

/**
 * Página de los registros que ya están en la pantalla y contienen lo buscado, para una fuente que no consulta la API (las
 * líneas de los documentos que invoca una factura).
 */
export function buscarEnLista<T>(
  registros: readonly T[],
  { q, pagina, tamanio }: ConsultaReferencia,
  texto: (registro: T) => string,
): Observable<Paginado<T>> {
  const buscado = q.trim().toLowerCase();
  const datos = registros.filter((r) => texto(r).toLowerCase().includes(buscado));
  const desde = (pagina - 1) * tamanio;
  return of({ datos: datos.slice(desde, desde + tamanio), total: datos.length, pagina, tamanio });
}

/**
 * Fuente de un selector en solo lectura: nombra los registros que informa `actual` y abre su ficha, sin búsqueda. Se usa
 * en la ficha de un documento para enlazar los demás («Remitos» en la ficha de una factura).
 *
 * protected readonly fuenteRemito = fuenteDeConsulta<Remito>({
 *   nombre: { singular: 'remito', plural: 'remitos' },
 *   etiqueta: (r) => r.numeroRemito,
 *   ficha: 'recepcion',
 * });
 */
export function fuenteDeConsulta<T extends { id: number }>(
  datos: Required<Pick<FuenteReferencia<T>, 'nombre' | 'etiqueta' | 'ficha'>>,
): FuenteReferencia<T> {
  return {
    ...datos,
    clave: (registro) => registro.id,
    columnas: [],
    buscar: ({ pagina, tamanio }) => of({ datos: [], total: 0, pagina, tamanio }),
  };
}

/**
 * Filtros propios del formulario dentro de la lista completa, junto a la búsqueda. Actualizan señales que lee
 * `buscar` y que se informan en `filtros` de la fuente.
 *
 * <app-selector-referencia ...>
 *   <ng-template appFiltrosReferencia>
 *     <label class="check"><input type="checkbox" [checked]="soloProveedor()" (change)="..." />Solo productos de este proveedor</label>
 *   </ng-template>
 * </app-selector-referencia>
 */
@Directive({ selector: 'ng-template[appFiltrosReferencia]' })
export class FiltrosReferencia {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * Modo del formulario único de una entidad: alta o edición en su página, ficha en solo lectura en su página
 * (`:id/ver`) o ficha en solo lectura dentro de un modal, sin cabecera ni barra de acciones.
 */
export type ModoFormulario = 'edicion' | 'lectura' | 'ficha';

/** Estado del registro junto al título de la ficha. */
export interface SelloFicha {
  texto: string;
  tono: Tono;
}

/**
 * Formulario de una entidad que se muestra como ficha en un modal («Ver» desde otro formulario). Es el mismo
 * componente de la página: recibe `id` (el parámetro de la ruta) y `modo` como inputs, y expone el título y el
 * estado del registro para la cabecera del modal.
 */
export interface FichaIncrustable {
  readonly fichaTitulo: Signal<string | null>;
  readonly fichaSello: Signal<SelloFicha | null>;
}

/** Ficha disponible para los «Ver» de los selectores, tal como la registra su feature. */
export interface FichaRegistrada {
  /** Entidad en singular, sobre el título del modal: «Proveedor». */
  entidad: string;
  /** Pantalla donde se modifica el registro: «Compras › Proveedores». */
  ubicacion: string;
  componente: () => Promise<Type<FichaIncrustable>>;
  /** Si la sesión tiene permiso para ver la entidad. */
  permitida: () => boolean;
}

/**
 * Fichas de las features, por clave. Lo provee la aplicación a partir de las features registradas: así una feature
 * abre la ficha de otra sin importarla (arquitectura-frontend.md, sección 5.3).
 */
export const REGISTRO_FICHAS = new InjectionToken<ReadonlyMap<string, FichaRegistrada>>(
  'REGISTRO_FICHAS',
);

/** Verdadero dentro de una ficha abierta en un modal: sus «Ver» no abren otra (un solo nivel). */
export const DENTRO_DE_FICHA = new InjectionToken<boolean>('DENTRO_DE_FICHA');

const NUMERO = new Intl.NumberFormat('es-AR');

/** «1 categoría activa», «12 categorías activas». */
export function cantidadActivos(cantidad: number, nombre: NombreEntidad): string {
  const una = cantidad === 1;
  const activo = `activ${nombre.femenino ? 'a' : 'o'}${una ? '' : 's'}`;
  return `${NUMERO.format(cantidad)} ${una ? nombre.singular : nombre.plural} ${activo}`;
}

/** «12 categorías». */
export function cantidadDe(cantidad: number, nombre: NombreEntidad): string {
  return `${NUMERO.format(cantidad)} ${cantidad === 1 ? nombre.singular : nombre.plural}`;
}

/** «Categorías activas.» */
export function descripcionPorDefecto(nombre: NombreEntidad): string {
  const plural = nombre.plural.charAt(0).toUpperCase() + nombre.plural.slice(1);
  return `${plural} ${nombre.femenino ? 'activas' : 'activos'}.`;
}

/** Partes de un texto con la coincidencia de la búsqueda resaltada: «Cristalería › [Cop]as». */
export function resaltar(texto: string, busqueda: string): { texto: string; resaltado: boolean }[] {
  const q = busqueda.trim().toLowerCase();
  const desde = q ? texto.toLowerCase().indexOf(q) : -1;
  if (desde < 0) return [{ texto, resaltado: false }];
  const hasta = desde + q.length;
  return [
    { texto: texto.slice(0, desde), resaltado: false },
    { texto: texto.slice(desde, hasta), resaltado: true },
    { texto: texto.slice(hasta), resaltado: false },
  ].filter((p) => p.texto);
}
