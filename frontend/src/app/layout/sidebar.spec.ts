import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { FEATURES, FeatureDef, NavItem } from '@core/navigation/feature.types';
import { CLAVE_GRUPOS_MENU } from './menu-estado';
import { Sidebar } from './sidebar';

@Component({ template: '' })
class Vacia {}

const item = (ruta: string, etiqueta: string, grupo?: NavItem['grupo'], orden = 10): NavItem => ({
  ruta,
  etiqueta,
  grupo,
  permiso: 'ventas:leer',
  orden,
});

const FEATURES_PRUEBA: FeatureDef[] = [
  { ruta: 'panel', rutas: async () => [], nav: [item('/panel', 'Inicio', undefined, 0)] },
  {
    ruta: 'ventas',
    rutas: async () => [],
    nav: [item('/ventas', 'Historial de ventas', 'Ventas')],
  },
  {
    ruta: 'ventas/facturacion',
    rutas: async () => [],
    nav: [item('/ventas/facturacion', 'Facturación', 'Ventas')],
  },
  {
    ruta: 'compras/facturas',
    rutas: async () => [],
    nav: [item('/compras/facturas', 'Facturas de proveedores', 'Compras')],
  },
  {
    ruta: 'compras/compromisos',
    rutas: async () => [],
    nav: [
      {
        ...item('/compras/compromisos', 'Pagos a proveedores', 'Compras'),
        contador: () =>
          signal({
            cantidad: 5,
            descripcion: '3 cuotas vencidas y 2 por vencer',
            tono: 'error' as const,
          }),
      },
    ],
  },
];

describe('Sidebar', () => {
  afterEach(() => localStorage.removeItem(CLAVE_GRUPOS_MENU));

  async function crear(url = '/panel') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Vacia }]),
        { provide: FEATURES, useValue: FEATURES_PRUEBA },
        { provide: AuthStore, useValue: { puede: () => true, usuario: signal(null) } },
      ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(Sidebar);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const estable = () => fixture.whenStable();
    const grupo = (nombre: string) =>
      Array.from(host.querySelectorAll<HTMLButtonElement>('.sidebar__grupo-boton')).find((b) =>
        b.textContent?.includes(nombre),
      )!;
    const visibles = () =>
      Array.from(host.querySelectorAll<HTMLElement>('nav ul:not([hidden]) .sidebar__item'))
        .map((a) => a.textContent?.trim().replace(/\s+/g, ' '))
        // En desarrollo, el menú suma la guía del sistema de diseño
        .filter((texto) => texto !== 'Sistema de diseño');
    const buscar = async (texto: string) => {
      const campo = host.querySelector<HTMLInputElement>('.sidebar__buscar-campo')!;
      campo.value = texto;
      campo.dispatchEvent(new Event('input'));
      await estable();
      return campo;
    };
    return { host, estable, grupo, visibles, buscar };
  }

  it('muestra los grupos en orden alfabético, plegados salvo el de la página actual', async () => {
    const { host, grupo, visibles } = await crear('/ventas/412');
    const grupos = Array.from(host.querySelectorAll('.sidebar__grupo-nombre')).map(
      (g) => g.textContent,
    );
    expect(grupos).toEqual(['Compras', 'Ventas']);
    expect(grupo('Ventas').getAttribute('aria-expanded')).toBe('true');
    expect(grupo('Compras').getAttribute('aria-expanded')).toBe('false');
    expect(visibles()).toEqual(['Inicio', 'Facturación', 'Historial de ventas']);
    const activa = host.querySelector('[aria-current="page"]');
    expect(activa?.textContent?.trim()).toBe('Historial de ventas');
  });

  it('despliega y pliega un grupo y recuerda los abiertos', async () => {
    const { grupo, estable, visibles } = await crear();
    grupo('Compras').click();
    await estable();
    expect(visibles()).toContain('Pagos a proveedores 5, 3 cuotas vencidas y 2 por vencer');
    expect(JSON.parse(localStorage.getItem(CLAVE_GRUPOS_MENU)!)).toEqual(['Compras']);

    grupo('Compras').click();
    await estable();
    expect(grupo('Compras').getAttribute('aria-expanded')).toBe('false');
    expect(JSON.parse(localStorage.getItem(CLAVE_GRUPOS_MENU)!)).toEqual([]);
  });

  it('un grupo plegado suma los avisos de sus ítems y marca que contiene la página actual', async () => {
    const { grupo, estable } = await crear('/compras/facturas');
    grupo('Compras').click();
    await estable();
    expect(grupo('Compras').querySelector('.sidebar__contador')?.textContent).toContain('5');
    expect(grupo('Compras').classList).toContain('sidebar__grupo-boton--con-activa');
  });

  it('busca sin distinguir acentos, con el grupo de cada resultado y la coincidencia resaltada', async () => {
    const { host, buscar } = await crear();
    await buscar('facturacion');
    const resultados = Array.from(host.querySelectorAll('.sidebar__resultado')).map((r) =>
      r.textContent?.trim().replace(/\s+/g, ' '),
    );
    expect(resultados).toEqual(['Facturación, Ventas']);
    expect(host.querySelector('mark')?.textContent).toBe('Facturación');
    expect(host.querySelector('.sidebar__grupo-boton')).toBeNull();
  });

  it('resalta una coincidencia parcial sin separar la palabra', async () => {
    const { host, buscar } = await crear();
    await buscar('prov');
    const etiquetas = Array.from(
      host.querySelectorAll('.sidebar__resultado > span:first-child'),
    ).map((r) => r.textContent);
    expect(etiquetas).toEqual(['Facturas de proveedores', 'Pagos a proveedores']);
  });

  it('Esc vacía la búsqueda sin propagar la tecla a la pantalla', async () => {
    const { host, buscar, estable } = await crear();
    const campo = await buscar('fact');
    const enDocumento = vi.fn();
    document.addEventListener('keydown', enDocumento);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    campo.dispatchEvent(esc);
    await estable();
    document.removeEventListener('keydown', enDocumento);
    expect(esc.defaultPrevented).toBe(true);
    expect(enDocumento).not.toHaveBeenCalled();
    expect(campo.value).toBe('');
    expect(host.querySelector('.sidebar__resultado')).toBeNull();
  });

  it('la tecla barra enfoca el buscador, salvo que el foco esté en un campo', async () => {
    const { host } = await crear();
    document.body.appendChild(host);
    const campo = host.querySelector<HTMLInputElement>('.sidebar__buscar-campo')!;
    const barra = () => new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });

    const otro = document.createElement('input');
    document.body.appendChild(otro);
    otro.focus();
    otro.dispatchEvent(barra());
    expect(document.activeElement).toBe(otro);

    otro.blur();
    document.body.dispatchEvent(barra());
    expect(document.activeElement).toBe(campo);
    otro.remove();
    host.remove();
  });
});
