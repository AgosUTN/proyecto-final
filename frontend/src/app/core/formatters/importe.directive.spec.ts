import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputImporte } from './importe.directive';

@Component({
  imports: [ReactiveFormsModule, InputImporte],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<input appImporte type="text" [formControl]="control" />`,
})
class Anfitrion {
  readonly control = new FormControl<number | null>(14900, Validators.required);
}

describe('InputImporte', () => {
  function crear() {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    const campo = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const escribir = (texto: string) => {
      campo.value = texto;
      campo.dispatchEvent(new Event('input'));
    };
    return { control: fixture.componentInstance.control, campo, escribir };
  }

  it('muestra el valor del control con separador de miles', () => {
    const { control, campo } = crear();
    expect(campo.value).toBe('14.900');

    control.setValue(1284600.5);
    expect(campo.value).toBe('1.284.600,50');

    control.setValue(null);
    expect(campo.value).toBe('');
  });

  it('entrega al control un número, con o sin separador de miles', () => {
    const { control, escribir } = crear();

    escribir('250.000');
    expect(control.value).toBe(250000);

    escribir('4500,25');
    expect(control.value).toBe(4500.25);

    escribir('32000');
    expect(control.value).toBe(32000);
  });

  it('deja el control vacío cuando se borra el texto', () => {
    const { control, escribir } = crear();
    escribir('');
    expect(control.value).toBeNull();
    expect(control.errors).toEqual({ required: true });
  });

  it('marca el error de importe ante un texto que no es un importe', () => {
    const { control, escribir } = crear();
    escribir('doce mil');
    expect(control.value).toBeNull();
    expect(control.errors?.['importe']).toBe(true);

    escribir('12.000');
    expect(control.errors).toBeNull();
  });

  it('normaliza el texto al salir del campo', () => {
    const { control, campo, escribir } = crear();
    escribir('32000');
    campo.dispatchEvent(new Event('blur'));
    expect(campo.value).toBe('32.000');
    expect(control.touched).toBe(true);
  });

  it('conserva el texto de un importe con más de dos decimales', () => {
    const { control, campo, escribir } = crear();
    escribir('10,125');
    campo.dispatchEvent(new Event('blur'));
    expect(campo.value).toBe('10,125');
    expect(control.value).toBe(10.125);
  });
});
