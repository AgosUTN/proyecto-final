import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ProductoFilaDto } from '../data-access/models/producto-fila.dto';
import ProductosPage from './productos-page';

@Component({ template: '' })
class Vacio {}

/**
 * Deja correr la navegación, los efectos y la detección de cambios sin esperar las solicitudes pendientes. El segundo
 * turno da lugar a la detección de cambios que se programa cuando un recurso recibe su respuesta.
 */
const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function fila(cambios: Partial<ProductoFilaDto> = {}): ProductoFilaDto {
  return {
    id: 7,
    nombre: 'Copa de cristal',
    codigoInterno: 'P-00007',
    categoria: 'Cristalería',
    cantidadVariantes: 2,
    precio: 14900,
    precioProximo: null,
    fotoPrincipal: null,
    stockDisponible: 18,
    stockMinimo: 4,
    activo: true,
    ...cambios,
  };
}

const FILAS: ProductoFilaDto[] = [
  fila(),
  fila({ id: 8, nombre: 'Vaso alto de vidrio', codigoInterno: 'P-00008', activo: false }),
];

async function crear() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'inventario/productos', component: ProductosPage },
        { path: 'inventario/productos/:id', component: Vacio },
        { path: 'login', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: () => true, limpiar: () => undefined } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/inventario/productos');
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  /** Solicitudes del listado: la página visible (25 filas) y el conteo de cada pestaña (una fila). */
  const deProductos = () => backend.match((r) => r.url === 'productos');
  const responderOpciones = () => {
    for (const url of ['categorias', 'proveedores']) {
      for (const req of backend.match((r) => r.url === url)) {
        req.flush({ datos: [], total: 0, pagina: 1, tamanio: 100 });
      }
    }
  };
  const responder = async (datos = FILAS) => {
    for (const req of deProductos()) {
      req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    }
    responderOpciones();
    await esperar();
  };
  const cortar = async () => {
    for (const req of [
      ...deProductos(),
      ...backend.match((r) => r.url === 'categorias' || r.url === 'proveedores'),
    ]) {
      req.error(new ProgressEvent('error'));
    }
    await esperar();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const filas = () => [...raiz.querySelectorAll('tbody tr')] as HTMLElement[];
  const pestanas = () =>
    [...raiz.querySelectorAll('[role="tab"]')].map((p) =>
      p.textContent?.replace(/\s+/g, ' ').trim(),
    );
  const boton = (etiqueta: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.includes(etiqueta));

  return { backend, raiz, responder, cortar, texto, filas, pestanas, boton };
}

describe('ProductosPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista los productos e indica la cantidad de cada pestaña', async () => {
    const { responder, texto, filas, pestanas } = await crear();
    await responder();

    expect(filas()).toHaveLength(2);
    expect(filas()[0].textContent).toContain('Copa de cristal');
    expect(filas()[0].textContent).toContain('Cristalería');
    expect(texto()).toContain('2 productos en el catálogo, incluidos los inactivos.');
    expect(pestanas()).toHaveLength(3);
    for (const pestana of pestanas()) expect(pestana).toMatch(/2$/);
  });

  it('sin respuesta del servidor muestra el aviso con «Reintentar» y conserva las pestañas', async () => {
    const { cortar, responder, texto, filas, pestanas, boton } = await crear();
    await cortar();

    expect(texto()).toContain('No fue posible cargar los productos');
    expect(texto()).toContain('No fue posible conectar con el servidor.');
    expect(pestanas()).toEqual(['Todos', 'Activos', 'Inactivos']);

    boton('Reintentar')!.click();
    await esperar();
    await responder();

    expect(texto()).not.toContain('No fue posible cargar los productos');
    expect(filas()).toHaveLength(2);
    expect(filas()[1].textContent).toContain('Vaso alto de vidrio');
  });
});
