import { Injectable, signal } from '@angular/core';
import { GRUPOS_NAV, GrupoNav } from '@core/navigation/feature.types';

/** Clave de localStorage con los grupos del menú lateral que la persona dejó abiertos. */
export const CLAVE_GRUPOS_MENU = 'shell:menu-grupos';

function leerAbiertos(): Set<GrupoNav> {
  try {
    const guardado: unknown = JSON.parse(localStorage.getItem(CLAVE_GRUPOS_MENU) ?? '[]');
    return new Set(
      Array.isArray(guardado)
        ? GRUPOS_NAV.filter((g) => (guardado as unknown[]).includes(g))
        : [],
    );
  } catch {
    return new Set();
  }
}

/**
 * Grupos abiertos del menú lateral. Es único para la aplicación, de modo que el menú fijo y el que se abre como drawer
 * muestran lo mismo, y se recuerda entre visitas.
 */
@Injectable({ providedIn: 'root' })
export class MenuEstado {
  private readonly _abiertos = signal(leerAbiertos());
  readonly abiertos = this._abiertos.asReadonly();

  estaAbierto(grupo: GrupoNav): boolean {
    return this._abiertos().has(grupo);
  }

  alternar(grupo: GrupoNav): void {
    const abiertos = new Set(this._abiertos());
    if (!abiertos.delete(grupo)) abiertos.add(grupo);
    this.guardar(abiertos);
  }

  /** Abre el grupo de la página actual, para que su opción quede a la vista. */
  abrir(grupo: GrupoNav): void {
    if (this._abiertos().has(grupo)) return;
    this.guardar(new Set(this._abiertos()).add(grupo));
  }

  private guardar(abiertos: Set<GrupoNav>): void {
    this._abiertos.set(abiertos);
    try {
      localStorage.setItem(CLAVE_GRUPOS_MENU, JSON.stringify([...abiertos]));
    } catch {
      // Sin almacenamiento disponible, la preferencia rige solo durante la visita.
    }
  }
}
