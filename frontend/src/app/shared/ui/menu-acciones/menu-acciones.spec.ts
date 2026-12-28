import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AccionMenu, MenuAcciones } from './menu-acciones';

@Component({
  imports: [MenuAcciones],
  template: `<app-menu-acciones
    [texto]="texto()"
    etiqueta="Agregar a integración"
    [acciones]="acciones"
  />`,
})
class Anfitrion {
  readonly texto = signal<string | undefined>('Agregar a integración');
  readonly elegida = signal<string | null>(null);
  readonly acciones: AccionMenu[] = [
    {
      etiqueta: 'Tiendanube',
      detalle: 'Agregado el 10/12/2026',
      sello: { texto: 'Publicado', tono: 'exito' },
      marcada: true,
      alHacer: () => this.elegida.set('Tiendanube'),
    },
    {
      etiqueta: 'Quitar de Tiendanube',
      peligro: true,
      separada: true,
      alHacer: () => this.elegida.set('Quitar'),
    },
  ];
}

const opciones = () => [
  ...document.querySelectorAll<HTMLElement>('.menu-acciones [role^="menuitem"]'),
];

describe('Menú de acciones', () => {
  afterEach(() =>
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')),
  );

  it('con texto, abre las opciones con detalle, sello, marca y separador', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    const disparador = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(disparador.textContent?.trim()).toBe('Agregar a integración');
    expect(disparador.getAttribute('aria-label')).toBeNull();

    disparador.click();
    await fixture.whenStable();
    const [tienda, quitar] = opciones();
    expect(tienda.getAttribute('role')).toBe('menuitemcheckbox');
    expect(tienda.getAttribute('aria-checked')).toBe('true');
    expect(tienda.textContent).toContain('Publicado');
    expect(tienda.textContent).toContain('Agregado el 10/12/2026');
    expect(quitar.classList).toContain('lista-flotante__opcion--peligro');
    expect(document.querySelector('.menu-acciones .lista-flotante__separador')).not.toBeNull();

    quitar.click();
    expect(fixture.componentInstance.elegida()).toBe('Quitar');
  });

  it('sin texto, es el botón «…» de una fila', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.texto.set(undefined);
    await fixture.whenStable();
    const disparador = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(disparador.getAttribute('aria-label')).toBe('Agregar a integración');
    expect(disparador.textContent?.trim()).toBe('');
  });
});
