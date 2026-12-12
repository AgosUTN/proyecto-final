import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AccionesFila, CeldaGrupo, CeldaTabla, ClaveFila, ColumnaTabla, Tabla } from './tabla';

interface Fila {
  id: number;
  nombre: string;
}

@Component({
  imports: [Tabla, AccionesFila],
  template: `
    <app-tabla
      etiqueta="Prueba"
      [columnas]="columnas"
      [filas]="filas"
      [claveFila]="clave"
      [activable]="activable()"
      [(activa)]="activa"
    >
      <ng-template appAccionesFila let-f>
        <button type="button" class="accion">Acciones de {{ f.nombre }}</button>
      </ng-template>
    </app-tabla>
  `,
})
class Anfitrion {
  readonly columnas: ColumnaTabla<Fila>[] = [
    { clave: 'nombre', encabezado: 'Nombre', principal: true, valor: (f) => f.nombre },
  ];
  readonly filas: Fila[] = [
    { id: 1, nombre: 'Primera' },
    { id: 2, nombre: 'Segunda' },
  ];
  readonly clave = (f: Fila) => f.id;
  readonly activable = signal(true);
  readonly activa = signal<ClaveFila | null>(null);
}

async function crear() {
  const fixture = TestBed.createComponent(Anfitrion);
  await fixture.whenStable();
  const filas = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')] as HTMLElement[];
  return { fixture, filas };
}

describe('Tabla: fila activa', () => {
  it('activa la fila con un clic y la marca como actual', async () => {
    const { fixture, filas } = await crear();
    filas()[1]!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe(2);
    expect(filas()[1]!.classList).toContain('tabla__fila--activa');
    expect(filas()[1]!.getAttribute('aria-current')).toBe('true');
    expect(filas()[0]!.getAttribute('aria-current')).toBeNull();
  });

  it('activa la fila con Intro y la deja enfocable', async () => {
    const { fixture, filas } = await crear();
    expect(filas()[0]!.getAttribute('tabindex')).toBe('0');
    filas()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe(1);
  });

  it('no activa la fila al usar un control propio de la fila', async () => {
    const { fixture, filas } = await crear();
    (filas()[0]!.querySelector('.accion') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBeNull();
  });

  it('sin activable, las filas no se activan ni son enfocables', async () => {
    const { fixture, filas } = await crear();
    fixture.componentInstance.activable.set(false);
    await fixture.whenStable();
    filas()[0]!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBeNull();
    expect(filas()[0]!.getAttribute('tabindex')).toBeNull();
  });
});

interface Variante {
  id: number;
  productoId: number;
  producto: string;
  sku: string;
  disponible: number;
}

@Component({
  imports: [Tabla, CeldaTabla, CeldaGrupo],
  template: `
    <app-tabla
      etiqueta="Stock"
      [columnas]="columnas"
      [filas]="filas"
      [claveFila]="clave"
      [grupoFila]="agrupar() ? grupo : null"
      activable
      [(activa)]="activa"
    >
      <ng-template appCeldaGrupo="sku" let-f let-filas="filas"
        >{{ f.producto }} ({{ filas.length }})</ng-template
      >
      <ng-template appCeldaGrupo="disponible" let-filas="filas">{{ total(filas) }}</ng-template>
      <ng-template appCelda="sku" let-f>{{ f.sku }}</ng-template>
    </app-tabla>
  `,
})
class AnfitrionGrupos {
  readonly columnas: ColumnaTabla<Variante>[] = [
    { clave: 'sku', encabezado: 'Variante', principal: true },
    { clave: 'disponible', encabezado: 'Disponible', alinear: 'fin', valor: (f) => f.disponible },
    {
      clave: 'reservado',
      encabezado: 'Reservado',
      alinear: 'fin',
      secundaria: true,
      ocultaEnTablet: true,
      valor: () => 0,
    },
  ];
  readonly filas: Variante[] = [
    { id: 1, productoId: 10, producto: 'Copa', sku: 'CRI-1', disponible: 4 },
    { id: 2, productoId: 10, producto: 'Copa', sku: 'CRI-2', disponible: 5 },
    { id: 3, productoId: 20, producto: 'Repasador', sku: 'TEX-1', disponible: 0 },
  ];
  readonly clave = (f: Variante) => f.id;
  readonly grupo = (f: Variante) => f.productoId;
  readonly agrupar = signal(true);
  readonly activa = signal<ClaveFila | null>(null);
  readonly total = (filas: Variante[]) => filas.reduce((s, f) => s + f.disponible, 0);
}

describe('Tabla: filas agrupadas', () => {
  async function crearGrupos() {
    const fixture = TestBed.createComponent(AnfitrionGrupos);
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    const grupos = () => [...raiz.querySelectorAll('tbody tr.tabla__grupo')] as HTMLElement[];
    const filas = () => [...raiz.querySelectorAll('tbody tr:not(.tabla__grupo)')] as HTMLElement[];
    return { fixture, raiz, grupos, filas };
  }

  it('encabeza cada grupo de filas consecutivas con su fila de grupo', async () => {
    const { grupos, filas } = await crearGrupos();
    const celdas = (g: HTMLElement) =>
      [...g.querySelectorAll('td')].map((td) => td.textContent?.trim());
    expect(grupos().map(celdas)).toEqual([
      ['Copa (2)', '9', ''],
      ['Repasador (1)', '0', ''],
    ]);
    expect(filas()).toHaveLength(3);
    expect(filas().every((f) => f.classList.contains('tabla__fila--en-grupo'))).toBe(true);
  });

  it('la fila de grupo no se activa', async () => {
    const { fixture, grupos, filas } = await crearGrupos();
    grupos()[0]!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBeNull();
    filas()[1]!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe(2);
  });

  it('marca las columnas secundarias y, sin agrupar, muestra solo las filas', async () => {
    const { fixture, raiz, grupos } = await crearGrupos();
    expect(raiz.querySelector('th.tabla__secundaria')?.textContent).toContain('Reservado');
    expect(raiz.querySelectorAll('.tabla__oculta-en-tablet').length).toBeGreaterThan(1);
    expect(raiz.querySelector('th.tabla__oculta-en-tablet')?.textContent).toContain('Reservado');
    fixture.componentInstance.agrupar.set(false);
    await fixture.whenStable();
    expect(grupos()).toHaveLength(0);
  });
});
