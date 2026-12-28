import { InjectionToken, Signal, Type } from '@angular/core';
import { Routes } from '@angular/router';
import { PermisoExigido } from '@core/auth/permisos';
import { FichaIncrustable } from '@shared/ui';

/**
 * Grupos del menú lateral, en orden alfabético: el orden en que se muestran, después de los ítems frecuentes sin grupo.
 */
export const GRUPOS_NAV = [
  'Análisis',
  'Catálogo',
  'Compras',
  'Configuración',
  'Depósito',
  'Ventas',
] as const;
export type GrupoNav = (typeof GRUPOS_NAV)[number];

/** Aviso de un ítem del menú: cuántos registros requieren atención. */
export interface ContadorNav {
  cantidad: number;
  /** Qué cuenta, para lectores de pantalla y como texto de ayuda: «3 cuotas vencidas y 2 por vencer». */
  descripcion: string;
  tono: 'error' | 'adv';
}

/**
 * Ítem del menú lateral. Sin ícono: la navegación del sistema de diseño es solo texto
 * (design-system.md, "Navegación").
 */
export interface NavItem {
  ruta: string;
  etiqueta: string;
  /** Sin grupo: ítem frecuente, al comienzo del menú (Inicio, Mostrador). */
  grupo?: GrupoNav;
  /** Con varios, alcanza con tener uno (una pantalla con pestañas de distinto permiso). */
  permiso: PermisoExigido;
  /** Posición entre los ítems sin grupo. Dentro de un grupo, los ítems se ordenan por su etiqueta. */
  orden: number;
  /**
   * Aviso que acompaña a la etiqueta; `null` cuando no hay registros que informar. Se invoca una vez, en un contexto de
   * inyección y solo si el usuario ve el ítem.
   */
  contador?: () => Signal<ContadorNav | null>;
}

/**
 * Ficha de una entidad de la feature, para los «Ver» de los selectores de referencia de cualquier formulario: el mismo
 * formulario de la página en modo `ficha` (design-system.md, «Referencias a otros registros»).
 */
export interface FichaDef {
  /** Clave que usan las fuentes de los selectores (`ficha: 'proveedor'`). */
  clave: string;
  /** Entidad en singular, sobre el título del modal: «Proveedor». */
  entidad: string;
  /**
   * Permiso para ver la entidad; con varios, alcanza con tener uno. Sin permiso, cualquier sesión la ve (solo la guía
   * `/sistema`).
   */
  permiso?: PermisoExigido;
  componente: () => Promise<Type<FichaIncrustable>>;
  /** Pantalla donde se modifica. Por defecto, el grupo y la etiqueta del primer ítem de menú: «Compras › Proveedores». */
  ubicacion?: string;
}

/**
 * Descripción de una feature en un único archivo: rutas, menú y fichas de sus entidades (arquitectura-frontend.md,
 * sección 5.4, registro distribuido). Los permisos que exige se declaran en cada `NavItem`, en el `permissionGuard`
 * de sus rutas y en cada `FichaDef`; qué permisos tiene cada rol no se define en el frontend.
 */
export interface FeatureDef {
  /** Segmento base de URL: 'inventario/stock'. */
  ruta: string;
  /** Carga diferida de las rutas internas (loadChildren). */
  rutas: () => Promise<Routes>;
  nav?: NavItem[];
  /**
   * Grupo que encabeza las migas cuando el primer ítem de menú de la feature no lo tiene (Mostrador, frecuente) o la
   * feature no tiene ítem de menú (venta por redes sociales, a la que se llega desde Nueva venta).
   */
  grupo?: GrupoNav;
  /** true en la tienda: usa el shell público. */
  publica?: boolean;
  /** Fichas de sus entidades que otras features abren con «Ver». */
  fichas?: FichaDef[];
}

/** Lista de features de la aplicación. Se provee en app.config.ts desde app.features.ts. */
export const FEATURES = new InjectionToken<FeatureDef[]>('FEATURES');
