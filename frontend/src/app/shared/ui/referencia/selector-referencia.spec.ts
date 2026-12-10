import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { of } from 'rxjs';
import {
  ClaveReferencia,
  DENTRO_DE_FICHA,
  FichaIncrustable,
  FichaRegistrada,
  FuenteReferencia,
  REGISTRO_FICHAS,
} from './referencia';
import { SelectorReferencia } from './selector-referencia';

interface Registro {
  id: number;
  codigo: string;
  nombre: string;
}

const REGISTROS: Registro[] = [
  { id: 1, codigo: 'A-1', nombre: 'Alfa' },
  { id: 2, codigo: 'B-2', nombre: 'Beta' },
  { id: 3, codigo: 'G-3', nombre: 'Gama' },
];

function fuente(extra: Partial<FuenteReferencia<Registro>> = {}): FuenteReferencia<Registro> {
  return {
    nombre: { singular: 'registro', plural: 'registros' },
    clave: (r) => r.id,
    etiqueta: (r) => r.nombre,
    codigo: (r) => r.codigo,
    columnas: [
      { clave: 'nombre', encabezado: 'Nombre', principal: true, valor: (r) => r.nombre },
      { clave: 'codigo', encabezado: 'Código', valor: (r) => r.codigo },
    ],
    buscar: ({ q, pagina, tamanio }) => {
      const datos = REGISTROS.filter((r) => r.nombre.toLowerCase().includes(q.toLowerCase()));
      return of({ datos: datos.slice(0, tamanio), total: datos.length, pagina, tamanio });
    },
    ficha: 'registro',
    ...extra,
  };
}

@Component({
  imports: [ReactiveFormsModule, SelectorReferencia],
  template: `
    <app-selector-referencia
      etiqueta="Registro"
      [fuente]="fuente"
      [multiple]="multiple()"
      [maximo]="maximo()"
      [actual]="actual()"
      [formControl]="control"
    />
  `,
})
class Anfitrion {
  readonly fuente = fuente();
  readonly control = new FormControl<ClaveReferencia | ClaveReferencia[] | null>(null);
  readonly multiple = signal(false);
  readonly maximo = signal<number | null>(null);
  readonly actual = signal<Registro | Registro[] | null>(null);
}

@Component({ template: '' })
class FichaVacia implements FichaIncrustable {
  readonly id = input<string>();
  readonly modo = input<string>();
  readonly fichaTitulo = signal('Alfa');
  readonly fichaSello = signal(null);
}

async function crear(opciones: { permitida?: boolean; dentroDeFicha?: boolean } = {}) {
  const permitida = signal(opciones.permitida ?? true);
  const componente = vi.fn(() => Promise.resolve(FichaVacia));
  const fichas = new Map<string, FichaRegistrada>([
    ['registro', { entidad: 'Registro', ubicacion: 'Grupo › Registros', componente, permitida }],
  ]);
  TestBed.configureTestingModule({
    providers: [
      { provide: REGISTRO_FICHAS, useValue: fichas },
      ...(opciones.dentroDeFicha ? [{ provide: DENTRO_DE_FICHA, useValue: true }] : []),
    ],
  });
  const fixture = TestBed.createComponent(Anfitrion);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;
  const input = raiz.querySelector('input[role="combobox"]') as HTMLInputElement;
  const estable = () => fixture.whenStable();
  const escribir = async (texto: string) => {
    input.value = texto;
    input.dispatchEvent(new Event('input'));
    await estable();
  };
  const ver = () => raiz.querySelector<HTMLButtonElement>('.campo__accion');
  return { fixture, raiz, input, escribir, ver, permitida, componente, estable };
}

/** Opciones del autocompletado, en el overlay del CDK. */
function opciones(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('.selector-referencia__lista [role="option"]')];
}

afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove()));

describe('SelectorReferencia', () => {
  it('elige un registro por autocompletado, con lo escrito resaltado y la lista completa al pie', async () => {
    const { fixture, input, escribir } = await crear();
    await escribir('al');

    const [alfa, pie] = opciones();
    expect(alfa.querySelector('strong')?.textContent).toBe('Al');
    // La parte resaltada no separa la palabra: «Alfa», no «Al fa»
    expect(alfa.querySelector('.lista-flotante__texto')?.textContent?.trim()).toMatch(/^Alfa/);
    expect(alfa.textContent).toContain('A-1');
    expect(pie.textContent).toContain('Abrir la lista completa');
    expect(pie.textContent).toContain('3 registros');
    expect(input.getAttribute('aria-expanded')).toBe('true');

    alfa.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.control.value).toBe(1);
    expect(input.value).toBe('Alfa');
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('elige con el teclado y vacía el valor al volver a escribir', async () => {
    const { fixture, input, escribir } = await crear();
    await escribir('beta');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    expect(fixture.componentInstance.control.value).toBe(2);

    await escribir('g');
    expect(fixture.componentInstance.control.value).toBeNull();
  });

  it('elige un registro desde la lista completa que abre la lupa', async () => {
    const { fixture, raiz, input, estable } = await crear();
    const lupa = raiz.querySelector<HTMLButtonElement>('.selector-referencia__lupa')!;
    expect(lupa.getAttribute('aria-label')).toBe('Buscar en la lista completa de registros');

    lupa.click();
    await estable();
    const filas = document.querySelectorAll<HTMLElement>('.modal--referencia tbody tr[role="row"]');
    expect(filas).toHaveLength(3);
    expect(document.querySelector('.modal--referencia h2')?.textContent).toContain(
      'Seleccionar registro',
    );

    filas[2].dispatchEvent(new MouseEvent('dblclick'));
    await estable();
    expect(fixture.componentInstance.control.value).toBe(3);
    expect(input.value).toBe('Gama');
    expect(document.querySelector('.modal--referencia')).toBeNull();
  });

  it('muestra «Ver» solo con un valor elegido y permiso para la entidad', async () => {
    const { fixture, ver, permitida, componente, estable } = await crear();
    expect(ver()).toBeNull();

    fixture.componentInstance.actual.set(REGISTROS[0]);
    fixture.componentInstance.control.setValue(1);
    await estable();
    expect(ver()?.getAttribute('aria-label')).toBe('Ver registro Alfa');

    permitida.set(false);
    await estable();
    expect(ver()).toBeNull();

    permitida.set(true);
    await estable();
    ver()!.click();
    await estable();
    expect(componente).toHaveBeenCalledOnce();
  });

  it('dentro de una ficha no ofrece «Ver»', async () => {
    const { fixture, ver, estable } = await crear({ dentroDeFicha: true });
    fixture.componentInstance.actual.set(REGISTROS[0]);
    fixture.componentInstance.control.setValue(1);
    await estable();
    expect(ver()).toBeNull();
  });

  it('en solo lectura no muestra la lupa y conserva «Ver»', async () => {
    const { fixture, raiz, ver, estable } = await crear();
    fixture.componentInstance.actual.set(REGISTROS[0]);
    fixture.componentInstance.control.setValue(1);
    fixture.componentInstance.control.disable();
    await estable();
    expect(raiz.querySelector('.selector-referencia__lupa')).toBeNull();
    expect(ver()).not.toBeNull();
  });

  it('con varios registros agrega chips que abren su ficha y respeta el máximo', async () => {
    const { fixture, raiz, input, escribir, componente, estable } = await crear();
    const anfitrion = fixture.componentInstance;
    anfitrion.multiple.set(true);
    anfitrion.maximo.set(2);
    anfitrion.actual.set([REGISTROS[0]]);
    anfitrion.control.setValue([1]);
    await estable();

    // Las ya elegidas no se sugieren
    await escribir('a');
    expect(opciones().map((o) => o.textContent?.trim())).not.toContain('AlfaA-1');
    opciones()[0].click();
    await estable();
    expect(anfitrion.control.value).toEqual([1, 2]);
    expect(input.value).toBe('');
    expect(input.disabled).toBe(true);
    expect(input.placeholder).toBe('Se alcanzó el máximo de 2 registros');

    const chips = raiz.querySelectorAll('.selector-referencia__elegidos .chip');
    expect([...chips].map((c) => c.querySelector('.chip__ver')?.textContent?.trim())).toEqual([
      'Alfa',
      'Beta',
    ]);
    raiz.querySelector<HTMLButtonElement>('.chip__ver')!.click();
    await estable();
    expect(componente).toHaveBeenCalledOnce();

    raiz.querySelector<HTMLButtonElement>('[aria-label="Quitar Alfa"]')!.click();
    await estable();
    expect(anfitrion.control.value).toEqual([2]);
    expect(input.disabled).toBe(false);
  });

  it('con varios registros en solo lectura muestra solo los chips, sin búsqueda ni cruz', async () => {
    const { fixture, raiz, estable } = await crear();
    const anfitrion = fixture.componentInstance;
    anfitrion.multiple.set(true);
    anfitrion.actual.set([REGISTROS[0], REGISTROS[1]]);
    anfitrion.control.setValue([1, 2]);
    anfitrion.control.disable();
    await estable();
    expect(raiz.querySelector('.selector-referencia__control')?.classList).toContain(
      'selector-referencia__control--oculto',
    );
    expect(raiz.querySelector('.selector-referencia__lupa')).toBeNull();
    expect(raiz.querySelector('.chip__quitar')).toBeNull();
    expect([...raiz.querySelectorAll('.chip__ver')].map((c) => c.textContent?.trim())).toEqual([
      'Alfa',
      'Beta',
    ]);
  });
});
