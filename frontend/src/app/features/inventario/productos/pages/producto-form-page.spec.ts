import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { ProductoDetalleDto } from '../data-access/models/producto-detalle.dto';
import ProductoFormPage from './producto-form-page';

@Component({ template: '' })
class Vacio {}

/** Deja correr la navegación y los efectos sin esperar las solicitudes pendientes. */
const esperar = () => new Promise((r) => setTimeout(r, 0));

const PRODUCTO: ProductoDetalleDto = {
  id: 1,
  nombre: 'Copa de vino cristal',
  codigoInterno: 'CRI-0142',
  categoria: 'Copas',
  cantidadVariantes: 2,
  precio: 15900,
  precioProximo: null,
  fotoPrincipal: null,
  stockDisponible: 12,
  stockMinimo: 5,
  activo: false,
  descripcion: 'Copa de cristal para vino tinto.',
  categoriaId: 2,
  proveedores: [{ id: 7, razonSocial: 'Cristalería Rigolleau S.A.' }],
  pesoUnitario: null,
  tamanioPorCapacidad: true,
  precioVigente: { valor: 15900, desde: '2026-11-30T12:00:00.000Z' },
  costoVigente: { valor: 8000, desde: '2026-11-30T12:00:00.000Z' },
  variantes: [
    {
      id: 1,
      codigoSku: 'CRI-0142-TRA-180',
      color: 'Transparente',
      material: null,
      tamanio: '180 ml',
      esPrincipal: true,
      altoCm: null,
      anchoCm: null,
      largoCm: null,
      activo: false,
      stockDisponible: 0,
      fotos: [],
    },
    {
      id: 3,
      codigoSku: 'CRI-0142-ROJ-180',
      color: 'Rojo',
      material: null,
      tamanio: '180 ml',
      esPrincipal: false,
      altoCm: null,
      anchoCm: null,
      largoCm: null,
      activo: false,
      stockDisponible: 12,
      fotos: [],
    },
  ],
  fechaCreacion: '2026-11-30T12:00:00.000Z',
};

async function crear(permisos: Permiso[], url = '/inventario/productos/1') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'inventario/productos', component: Vacio },
          { path: 'inventario/productos/nuevo', component: ProductoFormPage },
          { path: 'inventario/productos/:id', component: ProductoFormPage },
          { path: 'inventario/stock/movimientos', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  backend
    .expectOne((r) => r.url === 'categorias')
    .flush({ datos: [{ id: 2, nombre: 'Copas', padre: 'Cristalería', activo: true }], total: 1, pagina: 1, tamanio: 100 });
  if (url.endsWith('/1')) backend.expectOne('productos/1').flush({ datos: PRODUCTO });
  await harness.fixture.whenStable();

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const enlacesMovimientos = () =>
    [...raiz.querySelectorAll('a')]
      .filter((a) => a.textContent?.trim() === 'Ver movimientos')
      .map((a) => a.getAttribute('href'));
  const boton = (textoBoton: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === textoBoton);

  return { harness, backend, raiz, texto, enlacesMovimientos, boton };
}

describe('Formulario de producto', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('en la edición carga el producto y muestra el stock de cada variante con el enlace a sus movimientos', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar', 'stock:leer']);
    expect(f.texto()).toContain('Editar producto');
    expect((f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement).value).toBe(
      'Copa de vino cristal',
    );
    expect(f.texto()).toContain('Stock disponible: 0');
    expect(f.texto()).toContain('Stock disponible: 12');
    expect(f.enlacesMovimientos()).toEqual([
      '/inventario/stock/movimientos?varianteId=1',
      '/inventario/stock/movimientos?varianteId=3',
    ]);
  });

  it('sin stock:leer muestra el stock pero no el enlace a los movimientos', async () => {
    const f = await crear(['productos:leer', 'productos:editar']);
    expect(f.texto()).toContain('Stock disponible: 12');
    expect(f.enlacesMovimientos()).toEqual([]);
  });

  it('sin productos:editar es de solo lectura: campos deshabilitados y sin guardar', async () => {
    const f = await crear(['productos:leer']);
    expect(f.texto()).toContain('Detalle del producto');
    expect((f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement).disabled).toBe(true);
    expect(f.boton('Guardar cambios')).toBeUndefined();
    expect(f.raiz.querySelector('[aria-label^="Quitar la variante"]')).toBeNull();
  });

  it('en el alta no envía un formulario incompleto y marca los campos obligatorios', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar'], '/inventario/productos/nuevo');
    expect(f.texto()).toContain('Nuevo producto');
    expect(f.texto()).not.toContain('Stock disponible');

    (f.raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await f.harness.fixture.whenStable();
    expect(f.backend.match((r) => r.method === 'POST')).toHaveLength(0);
    expect(f.texto()).toContain('Campo obligatorio.');
  });

  it('organiza el formulario en pestañas con la cantidad de variantes', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const pestanas = [...f.raiz.querySelectorAll('[role="tab"]')].map((p) =>
      p.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(pestanas).toEqual([
      'Datos generales',
      'Precio y costo',
      'Variantes 2',
      'Fotos 0',
      'Dimensiones y envío',
    ]);
    expect(f.texto()).toContain('Copa de vino cristal · código CRI-0142');
  });

  it('al guardar el alta incompleta vuelve a Datos generales y enfoca el primer campo con error', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar'], '/inventario/productos/nuevo');
    const pestana = (texto: string) =>
      [...f.raiz.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((p) =>
        p.textContent?.includes(texto),
      )!;
    pestana('Fotos').click();
    await f.harness.fixture.whenStable();
    expect(pestana('Fotos').getAttribute('aria-selected')).toBe('true');

    (f.raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await f.harness.fixture.whenStable();
    expect(pestana('Datos generales').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(f.raiz.querySelector('input[formControlName="nombre"]'));
    expect(pestana('Datos generales').textContent).toContain('campos con error');
    expect(pestana('Precio y costo').textContent).toContain('campos con error');
  });

  it('un error en las medidas de una variante lleva a Dimensiones y envío sin enviar el formulario', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const alto = f.raiz.querySelector('input[formControlName="altoCm"]') as HTMLInputElement;
    alto.value = '0';
    alto.dispatchEvent(new Event('input'));
    (f.raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await f.harness.fixture.whenStable();

    expect(f.backend.match((r) => r.method === 'PUT')).toHaveLength(0);
    const activa = f.raiz.querySelector('[role="tab"][aria-selected="true"]')!;
    expect(activa.textContent).toContain('Dimensiones y envío');
    expect(activa.textContent).toContain('1 campo con error');
    expect(document.activeElement).toBe(alto);
    expect(f.texto()).toContain('1 campo requiere corrección en Dimensiones y envío.');
  });

  it('al guardar cambios envía el formulario completo con los ids de las variantes', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const nombre = f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement;
    nombre.value = 'Copa de vino cristal tallada';
    nombre.dispatchEvent(new Event('input'));
    (f.raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await esperar();

    const pedido = f.backend.expectOne((r) => r.method === 'PUT' && r.url === 'productos/1');
    expect(pedido.request.body).toMatchObject({
      nombre: 'Copa de vino cristal tallada',
      categoriaId: 2,
      proveedorIds: [7],
      variantes: [expect.objectContaining({ id: 1 }), expect.objectContaining({ id: 3 })],
    });
    pedido.flush({ datos: { ...PRODUCTO, nombre: 'Copa de vino cristal tallada' } });
    await esperar();
  });
});
