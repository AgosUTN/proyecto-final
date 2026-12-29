import { Component } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { errorInterceptor } from '@core/http/error.interceptor';
import {
  ConexionTiendanubeDto,
  SincronizacionTiendanubeDto,
} from '../data-access/models/tiendanube.dto';
import { SeccionesFormulario } from '@shared/ui';
import ConfiguracionPage from './configuracion-page';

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

/** Sincronización por defecto: todos los parámetros vacíos. */
const SINCRONIZACION_VACIA: SincronizacionTiendanubeDto = {
  automatica: false,
  frecuenciaMinutos: null,
  stockSeguridad: null,
  horaDiaria: null,
  ultimaEjecucion: null,
  proximaEjecucion: null,
  ultimaVerificacion: null,
  conteos: {
    todos: 0,
    sinEnviar: 0,
    publicados: 0,
    pendientes: 0,
    conError: 0,
    ocultos: 0,
    desvinculados: 0,
  },
  envio: null,
  importarCompras: false,
  importarDesde: null,
  ultimaImportacion: null,
  conteosCompras: {
    todas: 0,
    pendientes: 0,
    pagadas: 0,
    conProblema: 0,
    canceladas: 0,
    descartadas: 0,
  },
};

const RUTA = '/config/integraciones/tiendanube/configuracion';

/** Abre la configuración y responde la carga con la conexión y la sincronización indicadas. */
async function crear(
  conexion: ConexionTiendanubeDto,
  url = RUTA,
  sincronizacion = SINCRONIZACION_VACIA,
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'catalogo/tienda-online', component: Vacio },
          { path: 'config/integraciones/tiendanube/configuracion', component: ConfiguracionPage },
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
  backend.expectOne('tiendanube/sincronizacion').flush({ datos: sincronizacion });
  await esperar();
  await harness.fixture.whenStable();
  const raiz = harness.routeNativeElement as HTMLElement;

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const control = (nombre: string) =>
    raiz.querySelector(`[formControlName="${nombre}"]`) as HTMLInputElement & HTMLSelectElement;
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

describe('Configuración › Integraciones › Tiendanube', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('pide los datos de la aplicación, con la clave secreta obligatoria, y muestra la dirección de redirección', async () => {
    const f = await crear(SIN_CONFIGURAR);
    expect(f.texto()).toContain('Aplicación de Tiendanube');
    expect(f.texto()).toMatch(/\/api\/tiendanube-retorno/);
    expect(f.boton('Vincular tienda')?.disabled).toBe(true);

    await f.enviar();
    expect(f.texto()).toContain('4 campos requieren corrección en Aplicación');
    f.backend.expectNone('tiendanube/aplicacion');
    f.backend.expectNone('tiendanube/sincronizacion');
  });

  it('decisión PUBLICACION_TIENDANUBE: los parámetros de la sincronización llegan vacíos', async () => {
    const f = await crear(VINCULADA);
    expect(
      (f.raiz.querySelector('[formControlName="automatica"]') as HTMLInputElement).checked,
    ).toBe(false);
    expect(f.control('frecuenciaMinutos').selectedIndex).toBe(0);
    expect(f.control('stockSeguridad').value).toBe('');
    expect(f.control('horaDiaria').value).toBe('');
    expect(f.texto()).toContain('Todavía no se realizó ninguna verificación.');
  });

  it('guarda la aplicación sin reenviar la clave secreta si no se completa, y no envía la sincronización sin cambios', async () => {
    const f = await crear(VINCULADA);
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
    f.backend.expectOne('tiendanube/sincronizacion').flush({ datos: SINCRONIZACION_VACIA });
  });

  it('exige la frecuencia para activar la sincronización automática y guarda los parámetros', async () => {
    const f = await crear(VINCULADA);
    const automatica = f.raiz.querySelector('[formControlName="automatica"]') as HTMLInputElement;
    automatica.click();
    await f.enviar();
    expect(f.texto()).toContain('1 campo requiere corrección en Sincronización');
    f.backend.expectNone('tiendanube/sincronizacion');

    const frecuencia = f.control('frecuenciaMinutos');
    frecuencia.selectedIndex = 2; // Cada 5 minutos
    frecuencia.dispatchEvent(new Event('change'));
    f.escribir('stockSeguridad', '2');
    f.escribir('horaDiaria', '00:05');
    await f.enviar();

    const solicitud = f.backend.expectOne(
      (r) => r.url === 'tiendanube/sincronizacion' && r.method === 'PUT',
    );
    expect(solicitud.request.body).toEqual({
      automatica: true,
      frecuenciaMinutos: 5,
      stockSeguridad: 2,
      horaDiaria: '00:05',
      importarCompras: false,
      importarDesde: null,
    });
    solicitud.flush({ datos: { ...SINCRONIZACION_VACIA, automatica: true, frecuenciaMinutos: 5 } });
    await esperar();
    f.backend.expectOne('tiendanube/conexion').flush({ datos: VINCULADA });
    f.backend.expectOne('tiendanube/sincronizacion').flush({ datos: SINCRONIZACION_VACIA });
  });

  it('muestra la tienda vinculada con sus datos', async () => {
    const f = await crear(VINCULADA);
    expect(f.texto()).toContain('Vinculada');
    expect(f.texto()).toContain('Bazar Champagne');
    expect(f.texto()).toContain('write_products, read_locations');
    expect(f.boton('Desvincular')).toBeDefined();
  });

  it('informa una vinculación rechazada al volver de Tiendanube', async () => {
    const f = await crear(VINCULADA, `${RUTA}?vinculacion=rechazada`);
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

  it('verifica la tienda e informa los productos desvinculados, corregidos y sin vínculo', async () => {
    const f = await crear(VINCULADA);
    f.boton('Verificar la tienda')?.click();
    await esperar();
    f.backend.expectOne('tiendanube/verificar').flush({
      datos: {
        ...SINCRONIZACION_VACIA,
        ultimaVerificacion: {
          fecha: '2026-12-12T17:05:00.000Z',
          desvinculados: [{ productoId: 1, nombre: 'Tabla para picar' }],
          corregidos: [
            { productoId: 2, nombre: 'Copa de vino' },
            { productoId: 3, nombre: 'Jarra' },
          ],
          sinVinculo: [
            { idExterno: '9', nombre: 'Portavelas de vidrio', sku: null },
            { idExterno: '10', nombre: 'Copa de champagne', sku: 'CF-0098' },
          ],
        },
      },
    });
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain(
      '1 producto eliminado en Tiendanube quedó desvinculado y se corrigieron 2 productos con el precio o el stock modificados desde el panel. 2 productos de la tienda no tienen vínculo con el sistema.',
    );
    expect(f.texto()).toContain('«Portavelas de vidrio», sin SKU.');
    expect(f.texto()).toContain('«Copa de champagne», SKU CF-0098.');
  });

  it('decisión COMPRA_TIENDANUBE: activa la importación de compras con el día de hoy propuesto y lo guarda', async () => {
    const f = await crear(VINCULADA);
    expect(f.texto()).toContain('Compras de la tienda');
    expect(f.texto()).toContain('El stock se descuenta al registrarse el pago.');
    f.control('importarCompras').click();
    await f.harness.fixture.whenStable();
    expect(f.control('importarDesde').value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    f.escribir('importarDesde', '2026-12-01');
    await f.enviar();
    const solicitud = f.backend.expectOne(
      (r) => r.url === 'tiendanube/sincronizacion' && r.method === 'PUT',
    );
    expect(solicitud.request.body).toMatchObject({
      importarCompras: true,
      importarDesde: '2026-12-01',
    });
    solicitud.flush({
      datos: { ...SINCRONIZACION_VACIA, importarCompras: true, importarDesde: '2026-12-01' },
    });
    await esperar();
    f.backend.expectOne('tiendanube/conexion').flush({ datos: VINCULADA });
    f.backend.expectOne('tiendanube/sincronizacion').flush({ datos: SINCRONIZACION_VACIA });
  });

  it('exige el día desde el que se importan las compras para activar la importación', async () => {
    const f = await crear(VINCULADA);
    f.control('importarCompras').click();
    await f.harness.fixture.whenStable();
    f.escribir('importarDesde', '');
    await f.enviar();
    f.backend.expectNone('tiendanube/sincronizacion');
    expect(f.texto()).toContain('Importar desde');
  });

  it('avisa que la tienda se vinculó sin el permiso de lectura de órdenes', async () => {
    const f = await crear(VINCULADA);
    expect(f.texto()).toContain('La tienda se vinculó sin el permiso de lectura de órdenes.');
  });

  it('no avisa el permiso de órdenes si la tienda lo otorgó', async () => {
    const f = await crear({ ...VINCULADA, permisos: ['write_products', 'read_orders'] });
    expect(f.texto()).not.toContain('sin el permiso de lectura de órdenes');
  });

  it('decisión ENVIO_TIENDANUBE: avisa que la tienda no autorizó informar los envíos', async () => {
    const f = await crear(VINCULADA);
    expect(f.texto()).toContain('Envíos de la tiendaSin permiso');
    expect(f.texto()).toContain('La tienda no autorizó informar los envíos.');
  });

  it('informa los envíos activos si la tienda otorgó el permiso', async () => {
    const f = await crear({ ...VINCULADA, permisos: ['read_orders', 'write_fulfillment_orders'] });
    expect(f.texto()).toContain('Envíos de la tiendaActivos');
    expect(f.texto()).not.toContain('no autorizó informar los envíos');
  });

  it('con #compras abre la sección Sincronización y lleva la vista al bloque de las compras', async () => {
    const desplazados: string[] = [];
    const anterior = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      desplazados.push(this.id);
    };
    try {
      const f = await crear(VINCULADA, `${RUTA}#compras`);
      await f.harness.fixture.whenStable();
      const ficha = f.harness.fixture.debugElement.query(By.directive(SeccionesFormulario));
      expect(ficha.componentInstance.activa()).toBe('sincronizacion');
      expect(desplazados).toContain('compras');
    } finally {
      Element.prototype.scrollIntoView = anterior;
    }
  });
});
