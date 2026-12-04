import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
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

@Component({
  imports: [SeccionesFormulario, SeccionFormularioPanel, BarraAcciones],
  template: `
    <app-secciones-formulario
      #ficha
      etiqueta="Secciones del cliente"
      pestanas="telefono"
      [secciones]="secciones()"
    >
      <app-seccion-formulario
        seccion="identificacion"
        titulo="Identificación y contacto"
        descripcion="Datos del cliente."
      >
        <input id="razon-social" />
      </app-seccion-formulario>
      <app-seccion-formulario seccion="direcciones">
        <div class="bloque-formulario">
          <h2>Dirección fiscal</h2>
          <input id="calle" [attr.aria-invalid]="calleInvalida() ? 'true' : null" />
        </div>
      </app-seccion-formulario>
    </app-secciones-formulario>
    <app-barra-acciones [secciones]="ficha">
      <button type="submit">Guardar cambios</button>
    </app-barra-acciones>
  `,
})
class AnfitrionSoloTelefono {
  readonly secciones = signal<SeccionFormulario[]>([
    { id: 'identificacion', etiqueta: 'Identificación' },
    { id: 'direcciones', etiqueta: 'Direcciones' },
  ]);
  readonly calleInvalida = signal(false);
}

describe('Secciones del formulario con pestañas solo en teléfono', () => {
  async function crearSoloTelefono(telefono: boolean) {
    const pantalla = new BehaviorSubject<BreakpointState>({ matches: telefono, breakpoints: {} });
    TestBed.configureTestingModule({
      providers: [{ provide: BreakpointObserver, useValue: { observe: () => pantalla } }],
    });
    const fixture = TestBed.createComponent(AnfitrionSoloTelefono);
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    const ficha = fixture.debugElement.children[0]!.componentInstance as SeccionesFormulario;
    const paneles = () => [...raiz.querySelectorAll('app-seccion-formulario')] as HTMLElement[];
    const boton = (texto: string) =>
      [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto);
    return { fixture, raiz, ficha, paneles, boton, pantalla };
  }

  it('en escritorio y tablet muestra todas las secciones con su título, sin pestañas ni navegación', async () => {
    const { raiz, paneles, boton } = await crearSoloTelefono(false);
    expect(raiz.querySelector('[role="tablist"]')).toBeNull();
    expect(raiz.querySelector('.ficha--bloques')).not.toBeNull();
    expect(paneles().map((p) => p.hidden)).toEqual([false, false]);
    expect(paneles().map((p) => p.getAttribute('role'))).toEqual([null, null]);
    expect(raiz.querySelector('h2.bloque-formulario__titulo')!.textContent).toBe(
      'Identificación y contacto',
    );
    expect(paneles()[1]!.classList).toContain('seccion-formulario--grupo');
    expect(boton('Sección siguiente')).toBeUndefined();
  });

  it('en teléfono recorre las secciones por pestañas', async () => {
    const { fixture, raiz, paneles, boton, pantalla } = await crearSoloTelefono(false);
    pantalla.next({ matches: true, breakpoints: {} });
    await fixture.whenStable();
    expect(raiz.querySelectorAll('[role="tab"]')).toHaveLength(2);
    expect(paneles().map((p) => p.hidden)).toEqual([false, true]);
    expect(raiz.querySelector('.bloque-formulario__titulo')).toBeNull();
    expect(raiz.querySelector('.formulario__intro')!.textContent).toBe('Datos del cliente.');
    expect(boton('Sección siguiente')).toBeDefined();
  });

  it('sin pestañas enfoca el primer campo con error sin cambiar de sección', async () => {
    const { fixture, raiz, ficha } = await crearSoloTelefono(false);
    fixture.componentInstance.calleInvalida.set(true);
    fixture.componentInstance.secciones.update((s) =>
      s.map((x) => (x.id === 'direcciones' ? { ...x, errores: 1 } : x)),
    );
    await fixture.whenStable();
    ficha.enfocarPrimerError();
    await fixture.whenStable();
    expect(document.activeElement).toBe(raiz.querySelector('#calle'));
  });
});

@Component({
  imports: [SeccionesFormulario, SeccionFormularioPanel],
  template: `
    <app-secciones-formulario
      etiqueta="Secciones del producto"
      pestanas="telefono"
      distribucion="principal"
      [secciones]="secciones"
    >
      <app-seccion-formulario seccion="datos" titulo="Datos generales">
        <input id="nombre" />
      </app-seccion-formulario>
      <app-seccion-formulario seccion="precio" columna>
        <section class="bloque-formulario"><h2>Precio y costo</h2></section>
        <section class="bloque-formulario"><h2>Proveedores</h2></section>
      </app-seccion-formulario>
      <app-seccion-formulario seccion="variantes" titulo="Variantes y stock" ancha>
        <span seccion-cabecera class="resumen">9 unidades disponibles</span>
        <input id="color" />
      </app-seccion-formulario>
    </app-secciones-formulario>
  `,
})
class AnfitrionPrincipal {
  readonly secciones: SeccionFormulario[] = [
    { id: 'datos', etiqueta: 'Datos generales' },
    { id: 'precio', etiqueta: 'Precio y proveedores' },
    { id: 'variantes', etiqueta: 'Variantes' },
  ];
}

describe('Secciones del formulario con columna principal', () => {
  async function crearPrincipal(telefono: boolean) {
    const pantalla = new BehaviorSubject<BreakpointState>({ matches: telefono, breakpoints: {} });
    TestBed.configureTestingModule({
      providers: [{ provide: BreakpointObserver, useValue: { observe: () => pantalla } }],
    });
    const fixture = TestBed.createComponent(AnfitrionPrincipal);
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    const paneles = () => [...raiz.querySelectorAll('app-seccion-formulario')] as HTMLElement[];
    return { fixture, raiz, paneles };
  }

  it('en escritorio apila los bloques de la columna y lleva el resumen a la cabecera, junto al título', async () => {
    const { raiz, paneles } = await crearPrincipal(false);
    expect(raiz.querySelector('.ficha--principal')).not.toBeNull();
    expect(paneles()[1]!.classList).toContain('seccion-formulario--columna');
    expect(paneles()[1]!.classList).not.toContain('seccion-formulario--grupo');
    expect(paneles()[2]!.classList).toContain('seccion-formulario--ancha');
    const cabecera = paneles()[2]!.querySelector('.bloque-formulario__cabecera')!;
    expect(cabecera.querySelector('h2')!.textContent).toBe('Variantes y stock');
    expect(cabecera.querySelector('.resumen')!.textContent).toBe('9 unidades disponibles');
  });

  it('en teléfono la columna es una pestaña más y conserva el resumen sin el título', async () => {
    const { raiz, paneles } = await crearPrincipal(true);
    expect(raiz.querySelectorAll('[role="tab"]')).toHaveLength(3);
    expect(paneles()[1]!.classList).not.toContain('seccion-formulario--columna');
    expect(paneles().map((p) => p.hidden)).toEqual([false, true, true]);
    const cabecera = paneles()[2]!.querySelector('.bloque-formulario__cabecera')!;
    expect(cabecera.querySelector('h2')).toBeNull();
    expect(cabecera.querySelector('.resumen')).not.toBeNull();
  });
});
