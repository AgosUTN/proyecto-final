import { Signal, computed } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormGroup } from '@angular/forms';
import { map } from 'rxjs';
import type { SeccionFormulario } from '../ui/secciones-formulario/secciones-formulario';

/** Sección de un formulario con los controles que contiene, para contar sus errores. */
export interface SeccionCampos<K extends string = string> {
  id: string;
  etiqueta: string;
  campos: readonly K[];
  /** Errores que no corresponden a un control del grupo (por ejemplo, filas de un `FormArray` repartidas entre secciones). */
  contar?: () => number;
}

/** Controles habilitados e inválidos de una sección. Un `FormArray` cuenta como uno. */
export function erroresDeSeccion<F extends { [K in keyof F]: AbstractControl }>(
  form: FormGroup<F>,
  campos: readonly (keyof F & string)[],
): number {
  return campos.filter((c) => {
    const control = form.controls[c];
    return control.enabled && control.invalid;
  }).length;
}

/**
 * Estado de cada sección para las pestañas del formulario (`app-secciones-formulario`). Los errores y la marca de
 * sección completa se muestran después del primer intento de guardar, igual que el aviso de la barra de acciones.
 * Se recalcula con cada cambio del formulario (valor, estado, errores del servidor). Requiere contexto de inyección.
 *
 * @param cuentas cantidad neutra por sección (variantes, fotos, permisos), leída de signals.
 */
export function estadoSecciones<F extends { [K in keyof F]: AbstractControl }>(
  form: FormGroup<F>,
  secciones: readonly SeccionCampos<keyof F & string>[],
  enviado: Signal<boolean>,
  cuentas: () => Partial<Record<string, number | null>> = () => ({}),
): Signal<SeccionFormulario[]> {
  const version = toSignal(form.events.pipe(map((_, i) => i)), { initialValue: -1 });
  return computed(() => {
    version();
    const intentado = enviado();
    const cantidades = cuentas();
    return secciones.map((s) => {
      const errores = intentado ? erroresDeSeccion(form, s.campos) + (s.contar?.() ?? 0) : 0;
      return {
        id: s.id,
        etiqueta: s.etiqueta,
        errores,
        completa: intentado && errores === 0 && (s.campos.length > 0 || s.contar !== undefined),
        cuenta: cantidades[s.id] ?? null,
      };
    });
  });
}

/**
 * Aviso de la barra de acciones: cuántos campos requieren corrección y en qué secciones.
 * «1 campo requiere corrección en Datos generales.» · «3 campos requieren corrección en Datos generales y Variantes.»
 */
export function avisoDeErrores(
  secciones: readonly Pick<SeccionFormulario, 'etiqueta' | 'errores'>[],
): string | null {
  const conErrores = secciones.filter((s) => (s.errores ?? 0) > 0);
  const total = conErrores.reduce((suma, s) => suma + (s.errores ?? 0), 0);
  if (total === 0) return null;
  const nombres = conErrores.map((s) => s.etiqueta);
  const donde =
    nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
  return total === 1
    ? `1 campo requiere corrección en ${donde}.`
    : `${total} campos requieren corrección en ${donde}.`;
}
