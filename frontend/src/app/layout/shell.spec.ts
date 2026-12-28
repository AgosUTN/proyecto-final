import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FEATURES } from '@core/navigation/feature.types';
import { DialogoService } from '@shared/ui';
import { BehaviorSubject } from 'rxjs';
import { CLAVE_NAVEGACION, Shell } from './shell';

describe('Shell', () => {
  afterEach(() => localStorage.removeItem(CLAVE_NAVEGACION));

  async function crear(escritorio: boolean) {
    const pantalla = new BehaviorSubject<BreakpointState>({ matches: escritorio, breakpoints: {} });
    const abrirDrawer = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FEATURES, useValue: [] },
        { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
        { provide: DialogoService, useValue: { abrirDrawer } },
      ],
    });
    const fixture = TestBed.createComponent(Shell);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const boton = host.querySelector<HTMLButtonElement>('.shell__menu')!;
    const pulsar = async () => {
      boton.click();
      await fixture.whenStable();
    };
    return { host, boton, pulsar, abrirDrawer };
  }

  it('en escritorio el botón oculta y muestra la navegación lateral, y recuerda la preferencia', async () => {
    const { host, boton, pulsar, abrirDrawer } = await crear(true);
    expect(host.classList).not.toContain('shell--lateral-oculto');
    expect(boton.getAttribute('aria-label')).toBe('Ocultar menú');
    expect(boton.getAttribute('aria-expanded')).toBe('true');

    await pulsar();
    expect(host.classList).toContain('shell--lateral-oculto');
    expect(boton.getAttribute('aria-label')).toBe('Mostrar menú');
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(localStorage.getItem(CLAVE_NAVEGACION)).toBe('oculta');

    await pulsar();
    expect(host.classList).not.toContain('shell--lateral-oculto');
    expect(localStorage.getItem(CLAVE_NAVEGACION)).toBe('visible');
    expect(abrirDrawer).not.toHaveBeenCalled();
  });

  it('al ocultar la navegación, el pie de los formularios ocupa todo el ancho', async () => {
    const { host, pulsar } = await crear(true);
    const ancho = () => host.style.getPropertyValue('--ancho-lateral-efectivo');
    expect(ancho()).toBe('var(--ancho-lateral)');

    await pulsar();
    expect(ancho()).toBe('0px');

    await pulsar();
    expect(ancho()).toBe('var(--ancho-lateral)');
  });

  it('debajo de 960 px la navegación no ocupa ancho', async () => {
    const { host } = await crear(false);
    expect(host.style.getPropertyValue('--ancho-lateral-efectivo')).toBe('0px');
  });

  it('arranca con la navegación oculta si así quedó en la visita anterior', async () => {
    localStorage.setItem(CLAVE_NAVEGACION, 'oculta');
    const { host } = await crear(true);
    expect(host.classList).toContain('shell--lateral-oculto');
  });

  it('debajo de 960 px el botón abre el drawer', async () => {
    const { host, boton, pulsar, abrirDrawer } = await crear(false);
    expect(boton.getAttribute('aria-label')).toBe('Abrir menú');
    expect(boton.hasAttribute('aria-expanded')).toBe(false);
    await pulsar();
    expect(abrirDrawer).toHaveBeenCalledOnce();
    expect(host.classList).not.toContain('shell--lateral-oculto');
  });
});
