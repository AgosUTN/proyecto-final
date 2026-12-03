import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BarraAcciones } from '../barra-acciones/barra-acciones';
import {
  SeccionFormulario,
  SeccionFormularioPanel,
  SeccionesFormulario,
} from './secciones-formulario';

@Component({
  imports: [SeccionesFormulario, SeccionFormularioPanel, BarraAcciones],
  template: `
    <app-secciones-formulario
      #ficha
      etiqueta="Secciones de prueba"
      [secciones]="secciones()"
      [(activa)]="activa"
    >
      <app-seccion-formulario seccion="datos" descripcion="Datos de la prueba.">
        <input id="nombre" class="campo-prueba" />
      </app-seccion-formulario>
      <app-seccion-formulario seccion="condiciones">
        <input
          id="importe"
          class="campo-prueba"
          [attr.aria-invalid]="importeInvalido() ? 'true' : null"
        />
      </app-seccion-formulario>
      <app-seccion-formulario seccion="detalle">
        <p>Detalle de la prueba.</p>
      </app-seccion-formulario>
    </app-secciones-formulario>
    <app-barra-acciones [aviso]="aviso()" [secciones]="ficha">
      <button type="submit">Guardar cambios</button>
    </app-barra-acciones>
  `,
})
class Anfitrion {
  readonly secciones = signal<SeccionFormulario[]>([
    { id: 'datos', etiqueta: 'Datos generales' },
    { id: 'condiciones', etiqueta: 'Condiciones' },
    { id: 'detalle', etiqueta: 'Detalle', cuenta: 4 },
  ]);
  readonly activa = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly importeInvalido = signal(false);
}

async function crear() {
  const fixture = TestBed.createComponent(Anfitrion);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;
  const pestanas = () => [...raiz.querySelectorAll('[role="tab"]')] as HTMLButtonElement[];
  const paneles = () => [...raiz.querySelectorAll('[role="tabpanel"]')] as HTMLElement[];
  const boton = (texto: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto);
  const ficha = () => fixture.debugElement.children[0]!.componentInstance as SeccionesFormulario;
  return { fixture, raiz, pestanas, paneles, boton, ficha };
}

describe('Secciones del formulario', () => {
  it('muestra la primera sección y oculta las demás sin quitarlas del DOM', async () => {
    const { pestanas, paneles } = await crear();
    expect(pestanas().map((p) => p.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    expect(paneles()).toHaveLength(3);
    expect(paneles().map((p) => p.hidden)).toEqual([false, true, true]);
    expect(paneles()[0]!.textContent).toContain('Datos de la prueba.');
  });

  it('vincula cada pestaña con su sección según el patrón ARIA', async () => {
    const { raiz, pestanas, paneles } = await crear();
    expect(raiz.querySelector('[role="tablist"]')!.getAttribute('aria-label')).toBe(
      'Secciones de prueba',
    );
    pestanas().forEach((pestana, i) => {
      expect(pestana.getAttribute('aria-controls')).toBe(paneles()[i]!.id);
      expect(paneles()[i]!.getAttribute('aria-labelledby')).toBe(pestana.id);
    });
    expect(pestanas().map((p) => p.tabIndex)).toEqual([0, -1, -1]);
  });

  it('cambia de sección con un clic y con las flechas', async () => {
    const { fixture, pestanas, paneles } = await crear();
    pestanas()[1]!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe('condiciones');
    expect(paneles().map((p) => p.hidden)).toEqual([true, false, true]);

    pestanas()[1]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe('detalle');
    expect(document.activeElement).toBe(pestanas()[2]);

    pestanas()[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe('datos');
  });

  it('indica los errores, la sección completa y la cantidad de cada pestaña', async () => {
    const { fixture, pestanas } = await crear();
    fixture.componentInstance.secciones.set([
      { id: 'datos', etiqueta: 'Datos generales', errores: 2 },
      { id: 'condiciones', etiqueta: 'Condiciones', completa: true },
      { id: 'detalle', etiqueta: 'Detalle', cuenta: 4 },
    ]);
    await fixture.whenStable();
    expect(pestanas()[0]!.querySelector('.contador--error')!.textContent).toContain(
      '2 campos con error',
    );
    expect(pestanas()[1]!.textContent).toContain('Sección completa');
    expect(pestanas()[1]!.querySelector('.contador--error')).toBeNull();
    expect(pestanas()[2]!.querySelector('.contador')!.textContent?.trim()).toBe('4');
  });

  it('enfoca el primer campo con error de la primera sección con errores', async () => {
    const { fixture, raiz, paneles, ficha } = await crear();
    fixture.componentInstance.importeInvalido.set(true);
    fixture.componentInstance.secciones.update((s) =>
      s.map((x) => (x.id === 'condiciones' ? { ...x, errores: 1 } : x)),
    );
    await fixture.whenStable();

    ficha().enfocarPrimerError();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe('condiciones');
    expect(paneles()[1]!.hidden).toBe(false);
    expect(document.activeElement).toBe(raiz.querySelector('#importe'));
  });
});

describe('Barra de acciones', () => {
  it('muestra el aviso y los botones proyectados', async () => {
    const { fixture, raiz, boton } = await crear();
    expect(raiz.querySelector('.barra-acciones__aviso')!.textContent?.trim()).toBe('');
    fixture.componentInstance.aviso.set('1 campo requiere corrección en Datos generales.');
    await fixture.whenStable();
    expect(raiz.querySelector('.barra-acciones__aviso')!.textContent).toContain(
      '1 campo requiere corrección en Datos generales.',
    );
    expect(boton('Guardar cambios')).toBeDefined();
  });

  it('recorre las secciones y oculta la navegación que no corresponde en los extremos', async () => {
    const { fixture, boton } = await crear();
    expect(boton('Sección anterior')).toBeUndefined();
    boton('Sección siguiente')!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe('condiciones');
    expect(boton('Sección anterior')).toBeDefined();

    boton('Sección siguiente')!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe('detalle');
    expect(boton('Sección siguiente')).toBeUndefined();

    boton('Sección anterior')!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe('condiciones');
  });
});
