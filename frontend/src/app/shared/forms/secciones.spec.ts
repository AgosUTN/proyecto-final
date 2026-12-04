import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { SeccionCampos, avisoDeErrores, estadoSecciones } from './secciones';

function crearFormulario() {
  return new FormGroup({
    nombre: new FormControl('', Validators.required),
    codigo: new FormControl('', Validators.required),
    importe: new FormControl<number | null>(null, Validators.required),
    notas: new FormControl(''),
  });
}

type Campo = 'nombre' | 'codigo' | 'importe' | 'notas';

const SECCIONES: SeccionCampos<Campo>[] = [
  { id: 'datos', etiqueta: 'Datos generales', campos: ['nombre', 'codigo'] },
  { id: 'condiciones', etiqueta: 'Condiciones', campos: ['importe'] },
  { id: 'notas', etiqueta: 'Notas', campos: [] },
];

function crearEstado(form = crearFormulario(), extra?: () => number) {
  const enviado = signal(false);
  const secciones = extra
    ? [...SECCIONES, { id: 'filas', etiqueta: 'Filas', campos: [], contar: extra }]
    : SECCIONES;
  const estado = runInInjectionContext(TestBed.inject(Injector), () =>
    estadoSecciones(form, secciones, enviado, () => ({ notas: 3 })),
  );
  return { form, enviado, estado };
}

describe('Estado de las secciones del formulario', () => {
  it('no indica errores antes del primer intento de guardar', () => {
    const { estado } = crearEstado();
    expect(estado().map((s) => s.errores)).toEqual([0, 0, 0]);
    expect(estado().some((s) => s.completa)).toBe(false);
    expect(estado()[2]!.cuenta).toBe(3);
  });

  it('después de intentar guardar cuenta los campos con error de cada sección', () => {
    const { estado, enviado } = crearEstado();
    enviado.set(true);
    expect(estado().map((s) => s.errores)).toEqual([2, 1, 0]);
    expect(estado().map((s) => s.completa)).toEqual([false, false, false]);
  });

  it('se recalcula al corregir un campo y marca completa la sección sin errores', () => {
    const { estado, enviado, form } = crearEstado();
    enviado.set(true);
    form.controls.importe.setValue(1500);
    expect(estado()[1]).toMatchObject({ errores: 0, completa: true });
    form.controls.nombre.setValue('Registro');
    expect(estado()[0]).toMatchObject({ errores: 1, completa: false });
  });

  it('no cuenta los campos deshabilitados', () => {
    const { estado, enviado, form } = crearEstado();
    form.controls.codigo.disable();
    enviado.set(true);
    expect(estado()[0]!.errores).toBe(1);
  });

  it('suma los errores que informa la sección con su propio contador', () => {
    const errores = signal(2);
    const { estado, enviado } = crearEstado(crearFormulario(), () => errores());
    enviado.set(true);
    expect(estado()[3]).toMatchObject({ errores: 2, completa: false });
  });
});

describe('Aviso de errores', () => {
  it('sin errores no muestra aviso', () => {
    expect(avisoDeErrores([{ etiqueta: 'Datos generales', errores: 0 }])).toBeNull();
  });

  it('informa un campo en una sección', () => {
    expect(avisoDeErrores([{ etiqueta: 'Datos generales', errores: 1 }])).toBe(
      '1 campo requiere corrección en Datos generales.',
    );
  });

  it('informa varios campos y enumera las secciones', () => {
    expect(
      avisoDeErrores([
        { etiqueta: 'Datos generales', errores: 2 },
        { etiqueta: 'Precio y costo', errores: 0 },
        { etiqueta: 'Variantes', errores: 1 },
        { etiqueta: 'Dimensiones y envío', errores: 1 },
      ]),
    ).toBe('4 campos requieren corrección en Datos generales, Variantes y Dimensiones y envío.');
  });
});
