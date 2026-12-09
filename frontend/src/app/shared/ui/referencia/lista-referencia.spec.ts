import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DatosListaReferencia, ListaReferencia } from './lista-referencia';
import { FuenteReferencia, REGISTRO_FICHAS } from './referencia';

interface Registro {
  id: number;
  nombre: string;
  grupo: string;
}

const REGISTROS: Registro[] = [
  { id: 1, nombre: 'Alfa', grupo: 'Primero' },
  { id: 2, nombre: 'Beta', grupo: 'Primero' },
  { id: 3, nombre: 'Gama', grupo: 'Segundo' },
];

const FUENTE: FuenteReferencia<Registro> = {
  nombre: { singular: 'categoría', plural: 'categorías', femenino: true },
  clave: (r) => r.id,
  etiqueta: (r) => r.nombre,
  columnas: [
    { clave: 'nombre', encabezado: 'Categoría', principal: true, valor: (r) => r.nombre },
    { clave: 'grupo', encabezado: 'Grupo', valor: (r) => r.grupo },
  ],
  buscar: ({ q, pagina, tamanio }) => {
    const datos = REGISTROS.filter((r) => r.nombre.toLowerCase().includes(q.toLowerCase()));
    return of({ datos, total: datos.length, pagina, tamanio });
  },
  noElegible: (r) => (r.id === 1 ? 'En la orden' : null),
  ficha: 'categoria',
};

async function crear(datos: Partial<DatosListaReferencia<Registro>> = {}) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: DIALOG_DATA,
        useValue: {
          fuente: FUENTE,
          idTitulo: 'titulo',
          busqueda: '',
          activa: null,
          elegidas: [],
          selloElegida: 'Elegida',
          filtros: null,
          totalGeneral: null,
          ...datos,
        } satisfies DatosListaReferencia<Registro>,
      },
      { provide: DialogRef, useValue: { close } },
      { provide: REGISTRO_FICHAS, useValue: new Map() },
    ],
  });
  const fixture = TestBed.createComponent(ListaReferencia<Registro>);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;
  const filas = () => [...raiz.querySelectorAll<HTMLElement>('tbody tr[role="row"]')];
  const boton = (texto: string) =>
    [...raiz.querySelectorAll<HTMLButtonElement>('.modal__pie button')].find(
      (b) => b.textContent?.trim() === texto,
    )!;
  return { fixture, raiz, filas, boton, close };
}

describe('ListaReferencia', () => {
  it('muestra la grilla con el resumen y activa la primera fila que se puede elegir', async () => {
    const { raiz, filas } = await crear();
    expect(raiz.querySelector('.referencia__resumen')?.textContent?.trim()).toBe(
      '3 categorías activas',
    );
    expect(filas().map((f) => f.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
  });

  it('no permite elegir las filas deshabilitadas, que llevan su sello', async () => {
    const { fixture, filas, boton, close } = await crear();
    const [deshabilitada] = filas();
    expect(deshabilitada.getAttribute('aria-disabled')).toBe('true');
    expect(deshabilitada.querySelector('app-sello')?.textContent?.trim()).toBe('En la orden');

    deshabilitada.click();
    deshabilitada.dispatchEvent(new MouseEvent('dblclick'));
    await fixture.whenStable();
    expect(close).not.toHaveBeenCalled();
    expect(deshabilitada.getAttribute('aria-selected')).toBe('false');

    filas()[2].click();
    await fixture.whenStable();
    boton('Seleccionar').click();
    expect(close).toHaveBeenCalledWith(REGISTROS[2]);
  });

  it('marca como deshabilitadas las ya elegidas en un selector múltiple', async () => {
    const { filas } = await crear({ elegidas: [3] });
    expect(filas()[2].getAttribute('aria-disabled')).toBe('true');
    expect(filas()[2].querySelector('app-sello')?.textContent?.trim()).toBe('Elegida');
  });

  it('recorre con las flechas solo las filas que se pueden elegir y elige con Intro', async () => {
    const { fixture, raiz, close } = await crear();
    const busqueda = raiz.querySelector<HTMLInputElement>('input[type="search"]')!;
    busqueda.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    await fixture.whenStable();
    expect(busqueda.getAttribute('aria-activedescendant')).toMatch(/-2$/);

    busqueda.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    busqueda.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(close).toHaveBeenCalledWith(REGISTROS[2]);
  });

  it('busca con lo escrito en el campo y resume cuántas coinciden', async () => {
    const { raiz, filas } = await crear({ busqueda: 'ga' });
    expect(filas()).toHaveLength(1);
    expect(raiz.querySelector('.referencia__resumen')?.textContent?.trim()).toBe(
      '1 de 3 categorías activas coincide con «ga».',
    );
  });

  it('sin permiso para la ficha no ofrece «Ver»', async () => {
    const { raiz } = await crear();
    const textos = [...raiz.querySelectorAll('.modal__pie button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(textos).toEqual(['Cancelar', 'Seleccionar']);
  });
});
