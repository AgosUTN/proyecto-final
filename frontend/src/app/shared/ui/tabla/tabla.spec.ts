import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AccionesFila, ClaveFila, ColumnaTabla, Tabla } from './tabla';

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
