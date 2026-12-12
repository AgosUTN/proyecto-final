import { Component } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ConexionTiendanubeDto } from '../data-access/models/tiendanube.dto';
import TiendanubePage from './tiendanube-page';

@Component({ template: '' })
class Vacio {}

const esperar = () => new Promise((r) => setTimeout(r, 0));

const SIN_CONFIGURAR: ConexionTiendanubeDto = {
  aplicacion: null,
  vinculada: false,
  servicio: 'api',
  tiendaId: null,
  nombreTienda: null,
  urlTienda: null,
  permisos: [],
  fechaVinculacion: null,
};

const VINCULADA: ConexionTiendanubeDto = {
  aplicacion: { appId: '12345', nombre: 'ERP del bazar', correoContacto: 'sistemas@bazar.test' },
  vinculada: true,
  servicio: 'api',
  tiendaId: '1000001',
  nombreTienda: 'Bazar Champagne',
  urlTienda: 'https://bazar.mitiendanube.com',
  permisos: ['write_products', 'read_locations'],
  fechaVinculacion: '2026-12-11T23:00:00.000Z',
};

/** Abre la pestaña y responde la carga con la conexión indicada. */
async function crear(conexion: ConexionTiendanubeDto, url = '/config/parametros/tiendanube') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'config/parametros', component: Vacio },
          { path: 'config/parametros/tiendanube', component: TiendanubePage },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  backend.expectOne('tiendanube/conexion').flush({ datos: conexion });
  await esperar();
  await harness.fixture.whenStable();
  const raiz = harness.routeNativeElement as HTMLElement;

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const control = (nombre: string) =>
    raiz.querySelector(`[formControlName="${nombre}"]`) as HTMLInputElement;
  const escribir = (nombre: string, valor: string) => {
    const campo = control(nombre);
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const boton = (etiqueta: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.includes(etiqueta)) as
      HTMLButtonElement | undefined;
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  };
  return { harness, backend, raiz, texto, control, escribir, boton, enviar };
}

describe('Parámetros › Tiendanube', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('pide los datos de la aplicación, con la clave secreta obligatoria, y la dirección de redirección', async () => {
    const f = await crear(SIN_CONFIGURAR);
    expect(f.texto()).toContain('La aplicación de Tiendanube está pendiente de configuración.');
    const direccion = f.raiz.querySelector('input[readonly]') as HTMLInputElement;
    expect(direccion.value).toMatch(/\/api\/tiendanube-retorno$/);
    expect(f.boton('Vincular tienda')?.disabled).toBe(true);

    await f.enviar();
    expect(f.texto()).toContain('4 campos requieren corrección');
    f.backend.expectNone('tiendanube/aplicacion');
  });

  it('guarda la aplicación sin reenviar la clave secreta si no se completa', async () => {
    const f = await crear({ ...VINCULADA });
    expect(f.control('appId').value).toBe('12345');
    expect(f.control('secreto').value).toBe('');
    f.escribir('nombre', 'ERP Champagne Florentina');
    await f.enviar();

    const solicitud = f.backend.expectOne('tiendanube/aplicacion');
    expect(solicitud.request.method).toBe('PUT');
    expect(solicitud.request.body).toEqual({
      appId: '12345',
      nombre: 'ERP Champagne Florentina',
      correoContacto: 'sistemas@bazar.test',
      secreto: null,
    });
    solicitud.flush({ datos: VINCULADA });
    await esperar();
    f.backend.expectOne('tiendanube/conexion').flush({ datos: VINCULADA });
  });

  it('muestra la tienda vinculada con sus datos', async () => {
    const f = await crear(VINCULADA);
    expect(f.texto()).toContain('Tienda online vinculada: Bazar Champagne.');
    expect(f.texto()).toContain('Vinculada');
    expect(f.texto()).toContain('write_products, read_locations');
    expect(f.boton('Desvincular tienda')).toBeDefined();
  });

  it('informa una vinculación rechazada al volver de Tiendanube', async () => {
    const f = await crear(VINCULADA, '/config/parametros/tiendanube?vinculacion=rechazada');
    expect(f.texto()).toContain('Tiendanube no otorgó la autorización.');
  });

  it('informa el resultado de la importación de categorías con las omitidas', async () => {
    const f = await crear(VINCULADA);
    f.boton('Importar categorías de Tiendanube')?.click();
    await esperar();
    f.backend.expectOne('tiendanube/categorias/importar').flush({
      datos: {
        creadas: 2,
        vinculadas: 1,
        omitidas: [{ nombre: 'Templados', motivo: 'La categoría superior tiene productos.' }],
      },
    });
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('2 categorías creadas y 1 categoría vinculada con una existente.');
    expect(f.texto()).toContain('«Templados». La categoría superior tiene productos.');
  });
});
