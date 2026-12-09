import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { FichasReferencia } from './ficha-modal';
import {
  FichaIncrustable,
  FichaRegistrada,
  FuenteReferencia,
  ModoFormulario,
  REGISTRO_FICHAS,
} from './referencia';
import { SelectorReferencia } from './selector-referencia';

interface Registro {
  id: number;
  nombre: string;
}

const FUENTE: FuenteReferencia<Registro> = {
  nombre: { singular: 'registro', plural: 'registros' },
  clave: (r) => r.id,
  etiqueta: (r) => r.nombre,
  columnas: [{ clave: 'nombre', encabezado: 'Nombre', valor: (r) => r.nombre }],
  buscar: ({ pagina, tamanio }) => of({ datos: [], total: 0, pagina, tamanio }),
  ficha: 'registro',
};

/** Formulario de una entidad con un selector de referencia que también ofrece «Ver». */
@Component({
  imports: [ReactiveFormsModule, SelectorReferencia],
  template: `
    <p class="modo">{{ modo() }} {{ id() }}</p>
    <app-selector-referencia
      etiqueta="Relacionado"
      [fuente]="fuente"
      [actual]="relacionado"
      [formControl]="control"
    />
  `,
})
class FormularioPrueba implements FichaIncrustable {
  readonly id = input<string>();
  readonly modo = input<ModoFormulario>('edicion');
  readonly fuente = FUENTE;
  readonly relacionado = { id: 9, nombre: 'Otro' };
  readonly control = new FormControl<number | null>(9);
  readonly fichaTitulo = signal('Registro 4');
  readonly fichaSello = signal({ texto: 'Activo', tono: 'exito' as const });
}

const FICHA: FichaRegistrada = {
  entidad: 'Registro',
  ubicacion: 'Grupo › Registros',
  componente: () => Promise.resolve(FormularioPrueba),
  permitida: () => true,
};

afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove()));

describe('Ficha en un modal', () => {
  async function abrir() {
    TestBed.configureTestingModule({
      providers: [{ provide: REGISTRO_FICHAS, useValue: new Map([['registro', FICHA]]) }],
    });
    // El mismo formulario en su página ofrece «Ver»
    const pagina = TestBed.createComponent(FormularioPrueba);
    await pagina.whenStable();
    expect((pagina.nativeElement as HTMLElement).querySelector('.campo__accion')).not.toBeNull();

    await TestBed.inject(FichasReferencia).abrir('registro', 4);
    await pagina.whenStable();
    await new Promise((r) => setTimeout(r));
    await pagina.whenStable();
    return document.querySelector<HTMLElement>('.modal--ficha')!;
  }

  it('muestra el formulario en modo ficha, con el título, el estado y la nota de solo lectura', async () => {
    const modal = await abrir();
    expect(modal.querySelector('.modo')?.textContent?.trim()).toBe('ficha 4');
    expect(modal.querySelector('.modal__entidad')?.textContent?.trim()).toBe('Registro');
    expect(modal.querySelector('h2')?.textContent?.trim()).toBe('Registro 4');
    expect(modal.querySelector('app-sello')?.textContent?.trim()).toBe('Activo');
    expect(modal.querySelector('.modal__nota')?.textContent?.trim()).toBe(
      'Solo lectura. Para modificarlo, ir a Grupo › Registros.',
    );
  });

  it('no abre un segundo nivel: dentro de la ficha los selectores no ofrecen «Ver»', async () => {
    const modal = await abrir();
    expect(modal.querySelector('app-selector-referencia')).not.toBeNull();
    expect(modal.querySelector('.campo__accion')).toBeNull();
  });
});
