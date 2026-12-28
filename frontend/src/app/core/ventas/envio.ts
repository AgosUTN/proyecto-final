import { Signal, WritableSignal, computed, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Observable, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { NOMBRE_PROVINCIA, Provincia } from '@core/estados/nombres';
import { formatearArs } from '@core/formatters/ars.pipe';
import { components } from '@core/http/generated/api';

/** Envío que propone la tarifa de la provincia de destino (contrato: `PropuestaEnvio`). */
export type PropuestaEnvio = components['schemas']['PropuestaEnvio'];

/** Datos con los que se pide la propuesta: la provincia de destino y el total de la venta sin el envío. */
export interface ConsultaEnvio {
  provincia: Provincia;
  totalSinEnvio: number;
}

/** Espera entre un cambio de las líneas o de la provincia y la consulta de la propuesta. */
const ESPERA_MS = 300;

/** Texto de ayuda del costo de envío según la propuesta de la tarifa (decisiones de implementación, TARIFA_ENVIO). */
export function ayudaDeEnvio(propuesta: PropuestaEnvio | null, editado: boolean): string {
  const cambio = 'Con 0, el envío no tiene costo para el comprador.';
  if (!propuesta) return `Seleccionar la provincia para proponer la tarifa. ${cambio}`;
  const provincia = NOMBRE_PROVINCIA[propuesta.provincia];
  if (propuesta.envioGratis) {
    return editado
      ? `El total alcanza el envío gratuito; se informó otro costo. ${cambio}`
      : `Envío gratuito: el total de la venta alcanza el monto mínimo. ${cambio}`;
  }
  if (propuesta.importe === null)
    return `La tarifa de ${provincia} no tiene importe. Informar el costo.`;
  const tarifa = `Tarifa de ${provincia}: ${formatearArs(propuesta.importe)}.`;
  return editado ? `${tarifa} Se informó otro costo. ${cambio}` : `${tarifa} ${cambio}`;
}

/**
 * Propone el costo de envío de una venta con la tarifa de su provincia de destino (decisiones de implementación,
 * TARIFA_ENVIO): cada vez que cambian la provincia o el total sin el envío, consulta la propuesta y la aplica, salvo
 * que quien registra la venta haya informado otro costo (`editado`). Sin importe en la tarifa, se conserva lo
 * informado. Se llama en el contexto de inyección del componente.
 */
export function proponerEnvio(opciones: {
  consulta: Signal<ConsultaEnvio | null>;
  pedir: (consulta: ConsultaEnvio) => Observable<PropuestaEnvio>;
  aplicar: (importe: number) => void;
}): {
  propuesta: Signal<PropuestaEnvio | null>;
  editado: WritableSignal<boolean>;
  ayuda: Signal<string>;
} {
  const propuesta = signal<PropuestaEnvio | null>(null);
  const editado = signal(false);

  toObservable(opciones.consulta)
    .pipe(
      debounceTime(ESPERA_MS),
      distinctUntilChanged(
        (a, b) => a?.provincia === b?.provincia && a?.totalSinEnvio === b?.totalSinEnvio,
      ),
      switchMap((consulta) =>
        consulta ? opciones.pedir(consulta).pipe(catchError(() => of(null))) : of(null),
      ),
      takeUntilDestroyed(),
    )
    .subscribe((resultado) => {
      propuesta.set(resultado);
      if (resultado && resultado.importe !== null && !editado()) {
        opciones.aplicar(resultado.importe);
      }
    });

  return { propuesta, editado, ayuda: computed(() => ayudaDeEnvio(propuesta(), editado())) };
}
