import { effect, untracked } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { ModoFormulario, SelloFicha } from '@shared/ui';

/**
 * Transformación del input `modo` de un formulario. Con `withComponentInputBinding`, el router asigna `undefined` a
 * todo input que la ruta no informa: las rutas de alta y de edición no declaran `data.modo` y quedan en `edicion`.
 */
export function modoFormulario(modo: ModoFormulario | undefined): ModoFormulario {
  return modo ?? 'edicion';
}

/** Si el formulario se muestra en solo lectura: en su página (`:id/ver`) o como ficha en un modal. */
export function esLectura(modo: ModoFormulario): boolean {
  return modo !== 'edicion';
}

/**
 * Deshabilita el formulario mientras se muestra en solo lectura (design-system.md, «Ver y solo lectura»): sus controles
 * toman el estilo de `.formulario--lectura`. Se llama en el constructor de la página.
 */
export function bloquearEnLectura(form: AbstractControl, lectura: () => boolean): void {
  effect(() => {
    if (lectura()) untracked(() => form.disable());
  });
}

/** Sello de estado de un maestro, junto al título de su ficha: «Activo» o «Inactivo» («Activa», con `femenino`). */
export function selloDeActivo(activo: boolean, femenino = false): SelloFicha {
  const final = femenino ? 'a' : 'o';
  return activo
    ? { texto: `Activ${final}`, tono: 'exito' }
    : { texto: `Inactiv${final}`, tono: 'neutro' };
}

const NUMERO = new Intl.NumberFormat('es-AR');

/** Plazo en días para el modo lectura: «1 día», «30 días». Sin valor, una cadena vacía. */
export function textoDias(dias: number | null | undefined): string {
  if (dias === null || dias === undefined) return '';
  return `${NUMERO.format(dias)} ${dias === 1 ? 'día' : 'días'}`;
}
