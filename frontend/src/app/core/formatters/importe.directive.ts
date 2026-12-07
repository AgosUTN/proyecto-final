import { Directive, ElementRef, forwardRef, inject } from '@angular/core';
import {
  ControlValueAccessor,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  ValidationErrors,
  Validator,
} from '@angular/forms';
import { formatearImporte, leerImporte } from './importe';

/**
 * Campo de importe de un formulario reactivo (design-system.md, «Formatos»). Muestra el valor con separador de miles
 * y sin el signo de pesos, que va como prefijo de `app-campo`, y entrega al control un número o `null` si está vacío.
 * Un texto que no es un importe deja el control con el error `importe`. Al salir del campo, el texto se normaliza.
 *
 * <app-campo etiqueta="Límite de crédito" prefijo="$" [error]="errorDe('limiteCredito')">
 *   <input appInput="num" appImporte type="text" inputmode="decimal" formControlName="limiteCredito" />
 * </app-campo>
 */
@Directive({
  selector: 'input[appImporte]',
  host: { '(input)': 'alEscribir()', '(blur)': 'alSalir()' },
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => InputImporte), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => InputImporte), multi: true },
  ],
})
export class InputImporte implements ControlValueAccessor, Validator {
  private readonly campo = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private alCambiar: (valor: number | null) => void = () => undefined;
  private alTocar: () => void = () => undefined;
  private invalido = false;

  writeValue(valor: number | null): void {
    this.invalido = false;
    this.campo.value = valor == null ? '' : formatearImporte(valor);
  }

  registerOnChange(fn: (valor: number | null) => void): void {
    this.alCambiar = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.alTocar = fn;
  }

  setDisabledState(deshabilitado: boolean): void {
    this.campo.disabled = deshabilitado;
  }

  validate(): ValidationErrors | null {
    return this.invalido ? { importe: true } : null;
  }

  protected alEscribir(): void {
    const texto = this.campo.value.trim();
    const valor = texto === '' ? null : leerImporte(texto);
    this.invalido = texto !== '' && valor === null;
    this.alCambiar(valor);
  }

  protected alSalir(): void {
    const valor = leerImporte(this.campo.value.trim());
    // Solo se normaliza un importe que el formato conserva: con más de dos decimales queda como se escribió
    if (valor !== null && leerImporte(formatearImporte(valor)) === valor) {
      this.campo.value = formatearImporte(valor);
    }
    this.alTocar();
  }
}
