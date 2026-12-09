import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';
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

/** Crea la página; en teléfono (debajo de 640 px) las secciones van en pestañas y en escritorio se ven todas. */
async function crear(permisos: Permiso[], url = '/inventario/productos/1', telefono = false) {
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: telefono, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'inventario/productos', component: Vacio },
          { path: 'inventario/productos/nuevo', component: ProductoFormPage },
          {
            path: 'inventario/productos/:id/ver',
            component: ProductoFormPage,
            data: { modo: 'lectura' },
          },
          { path: 'inventario/productos/:id', component: ProductoFormPage },
          { path: 'inventario/stock/movimientos', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  if (/\/1(\/ver)?$/.test(url)) backend.expectOne('productos/1').flush({ datos: PRODUCTO });
  await harness.fixture.whenStable();

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const enlacesMovimientos = () =>
    [...raiz.querySelectorAll('a[aria-label^="Ver los movimientos"]')].map((a) =>
      a.getAttribute('href'),
    );
  const stocks = () =>
    [...raiz.querySelectorAll('.variantes__stock .num')].map((e) => e.textContent?.trim());
  const pestana = (textoPestana: string) =>
    [...raiz.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((p) =>
      p.textContent?.includes(textoPestana),
    )!;
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  };
  const boton = (textoBoton: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === textoBoton);

  return { harness, backend, raiz, texto, enlacesMovimientos, stocks, pestana, enviar, boton };
}

describe('Formulario de producto', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('en la edición carga el producto y muestra el stock de cada variante con el enlace a sus movimientos', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar', 'stock:leer']);
    expect(f.texto()).toContain('Editar producto');
    expect(
      (f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement).value,
    ).toBe('Copa de vino cristal');
    expect(f.stocks()).toEqual(['0', '12']);
    expect(f.enlacesMovimientos()).toEqual([
      '/inventario/stock/movimientos?varianteId=1',
      '/inventario/stock/movimientos?varianteId=3',
    ]);
  });

  it('sin stock:leer muestra el stock pero no el enlace a los movimientos', async () => {
    const f = await crear(['productos:leer', 'productos:editar']);
    expect(f.stocks()).toEqual(['0', '12']);
    expect(f.enlacesMovimientos()).toEqual([]);
  });

  it('sin productos:editar es de solo lectura: campos deshabilitados y sin guardar', async () => {
    const f = await crear(['productos:leer']);
    expect(f.raiz.querySelector('h1')?.textContent).toContain('Copa de vino cristal');
    expect(f.raiz.querySelector('form')?.classList).toContain('formulario--lectura');
    expect(f.texto()).not.toContain('Editar producto');
    expect(
      (f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement).disabled,
    ).toBe(true);
    expect(f.boton('Guardar cambios')).toBeUndefined();
    expect(f.raiz.querySelector('[aria-label^="Quitar la variante"]')).toBeNull();
    // Los proveedores quedan como chips, sin búsqueda ni cruz para quitarlos
    expect(f.raiz.querySelector('.selector-referencia__elegidos')?.textContent).toContain(
      'Cristalería Rigolleau S.A.',
    );
    expect(f.raiz.querySelector('[aria-label="Quitar Cristalería Rigolleau S.A."]')).toBeNull();
    expect(
      f.raiz.querySelector('[aria-label="Buscar en la lista completa de proveedores"]'),
    ).toBeNull();
  });

  it('en :id/ver muestra la ficha en solo lectura aunque haya permiso de edición, con «Editar producto»', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      '/inventario/productos/1/ver',
    );
    expect(f.raiz.querySelector('h1')?.textContent).toContain('Copa de vino cristal');
    expect(f.raiz.querySelector('.sello')?.textContent).toContain('Inactivo');
    expect(f.raiz.querySelector('form')?.classList).toContain('formulario--lectura');
    expect(
      (f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement).disabled,
    ).toBe(true);
    expect(f.boton('Guardar cambios')).toBeUndefined();
    expect(f.boton('Registrar precio')).toBeUndefined();
    expect(f.boton('Activar producto')).toBeUndefined();
    expect(f.texto()).toContain('$15.900');
    const acciones = [...f.raiz.querySelectorAll('.barra-acciones a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(acciones).toEqual(['Volver', 'Editar producto']);
  });

  it('en el alta no envía un formulario incompleto y marca los campos obligatorios', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      '/inventario/productos/nuevo',
    );
    expect(f.texto()).toContain('Nuevo producto');
    expect(f.stocks()).toEqual(['0']);
    expect(f.enlacesMovimientos()).toEqual([]);
    expect(f.raiz.querySelector('.variantes__fotos')?.textContent).toContain('Al guardar');

    (f.raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await f.harness.fixture.whenStable();
    expect(f.backend.match((r) => r.method === 'POST')).toHaveLength(0);
    expect(f.texto()).toContain('Campo obligatorio.');
  });

  it('en escritorio muestra todas las secciones a la vez, sin pestañas, con el resumen del stock', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    expect(f.raiz.querySelectorAll('[role="tab"]')).toHaveLength(0);
    const titulos = [...f.raiz.querySelectorAll('.bloque-formulario__titulo')].map((t) =>
      t.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(titulos).toEqual([
      'Datos generales',
      'Precio y costo',
      'Proveedores *',
      'Variantes y stock',
    ]);
    expect(f.texto()).toContain('12 unidades disponibles; el mínimo del producto es 5.');
    expect(f.texto()).toContain('1 asignado');
    expect(f.texto()).toContain('49,7 %');
  });

  it('muestra la categoría y los proveedores asignados en sus selectores de referencia', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const categoria = f.raiz.querySelector(
      'app-selector-referencia[formControlName="categoriaId"] input',
    ) as HTMLInputElement;
    expect(categoria.value).toBe('Copas');
    const chips = [...f.raiz.querySelectorAll('.selector-referencia__elegidos .chip')].map((c) =>
      c.textContent?.trim(),
    );
    expect(chips).toEqual(['Cristalería Rigolleau S.A.']);
    expect(f.raiz.querySelector('[aria-label="Quitar Cristalería Rigolleau S.A."]')).not.toBeNull();
    expect(
      f.raiz.querySelector('[aria-label="Buscar en la lista completa de proveedores"]'),
    ).not.toBeNull();
  });

  it('en teléfono organiza el formulario en pestañas con la cantidad de variantes', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      undefined,
      true,
    );
    const pestanas = [...f.raiz.querySelectorAll('[role="tab"]')].map((p) =>
      p.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(pestanas).toEqual(['Datos generales', 'Precio y proveedores', 'Variantes 2']);
    expect(f.texto()).toContain('Copa de vino cristal · código CRI-0142');
  });

  it('al guardar el alta incompleta vuelve a Datos generales y enfoca el primer campo con error', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      '/inventario/productos/nuevo',
      true,
    );
    f.pestana('Variantes').click();
    await f.harness.fixture.whenStable();
    expect(f.pestana('Variantes').getAttribute('aria-selected')).toBe('true');

    await f.enviar();
    expect(f.pestana('Datos generales').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(f.raiz.querySelector('input[formControlName="nombre"]'));
    expect(f.pestana('Datos generales').textContent).toContain('campos con error');
    expect(f.pestana('Precio y proveedores').textContent).toContain('campos con error');
  });

  it('un error en las medidas de una variante lleva a Variantes sin enviar el formulario', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      undefined,
      true,
    );
    const alto = f.raiz.querySelector('input[formControlName="altoCm"]') as HTMLInputElement;
    alto.value = '0';
    alto.dispatchEvent(new Event('input'));
    await f.enviar();

    expect(f.backend.match((r) => r.method === 'PUT')).toHaveLength(0);
    const activa = f.raiz.querySelector('[role="tab"][aria-selected="true"]')!;
    expect(activa.textContent).toContain('Variantes');
    expect(activa.textContent).toContain('1 campo con error');
    expect(document.activeElement).toBe(alto);
    expect(f.texto()).toContain('1 campo requiere corrección en Variantes.');
  });

  it('en escritorio enfoca el campo con error sin cambiar de sección', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const largo = f.raiz.querySelectorAll<HTMLInputElement>('input[formControlName="largoCm"]')[1];
    largo.value = '1.234';
    largo.dispatchEvent(new Event('input'));
    await f.enviar();

    expect(f.backend.match((r) => r.method === 'PUT')).toHaveLength(0);
    expect(document.activeElement).toBe(largo);
    expect(f.texto()).toContain('Hasta dos decimales.');
  });

  it('abre las fotos de una variante en un drawer', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const fotos = f.raiz.querySelector<HTMLButtonElement>('button.miniaturas')!;
    expect(fotos.getAttribute('aria-label')).toBe('Fotos de CRI-0142-TRA-180, sin fotos');
    fotos.click();
    await f.harness.fixture.whenStable();

    const drawer = document.querySelector('app-fotos-drawer') as HTMLElement;
    expect(drawer.textContent).toContain('Fotos de la variante');
    expect(drawer.textContent).toContain('Transparente · 180 ml · Variante principal');
    expect(drawer.textContent).toContain('La variante principal necesita al menos una');
    [...drawer.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Cerrar')!.click();
    await f.harness.fixture.whenStable();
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
