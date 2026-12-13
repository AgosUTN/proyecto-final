import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { SeccionDePagina, SeccionesPagina } from './secciones-pagina';

@Component({
  imports: [SeccionesPagina, SeccionDePagina],
  template: `
    <app-secciones-pagina
      #paginas
      etiqueta="Secciones de la venta"
      [secciones]="secciones()"
      [(activa)]="activa"
    />
    <section id="lineas" [appSeccionPagina]="paginas" seccion="productos">Líneas</section>
    <section id="pago" [appSeccionPagina]="paginas" seccion="pago">Pago</section>
    <section id="comprobantes" [appSeccionPagina]="paginas" seccion="pago">Comprobantes</section>
  `,
})
class Pagina {
  readonly secciones = signal([
    { id: 'productos', etiqueta: 'Productos', cuenta: 2 },
    { id: 'pago', etiqueta: 'Pago', errores: 1 },
  ]);
  readonly activa = signal<string | null>(null);
}

describe('SeccionesPagina', () => {
  const medidas = new BehaviorSubject<BreakpointState>({ matches: true, breakpoints: {} });

  function crear(telefono: boolean) {
    medidas.next({ matches: telefono, breakpoints: {} });
    TestBed.configureTestingModule({
      providers: [{ provide: BreakpointObserver, useValue: { observe: () => medidas } }],
    });
    const fixture = TestBed.createComponent(Pagina);
    fixture.detectChanges();
    const raiz = fixture.nativeElement as HTMLElement;
    const oculto = (id: string) => raiz.querySelector<HTMLElement>(`#${id}`)!.hidden;
    const pestanas = () => [...raiz.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    return { fixture, oculto, pestanas };
  }

  it('en escritorio y tablet no muestra pestañas y deja todos los paneles a la vista', () => {
    const { oculto, pestanas } = crear(false);
    expect(pestanas()).toHaveLength(0);
    expect([oculto('lineas'), oculto('pago'), oculto('comprobantes')]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('en teléfono muestra los paneles de la pestaña activa', () => {
    const { fixture, oculto, pestanas } = crear(true);
    expect(pestanas().map((p) => p.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect([oculto('lineas'), oculto('pago'), oculto('comprobantes')]).toEqual([false, true, true]);

    pestanas()[1].click();
    fixture.detectChanges();
    expect([oculto('lineas'), oculto('pago'), oculto('comprobantes')]).toEqual([
      true,
      false,
      false,
    ]);
    expect(fixture.componentInstance.activa()).toBe('pago');
  });

  it('se recorre con las flechas e informa los campos con error', () => {
    const { fixture, oculto, pestanas } = crear(true);
    expect(pestanas()[1].textContent).toContain('1 campo con error');
    pestanas()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(oculto('pago')).toBe(false);
  });
});
