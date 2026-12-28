import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ToastService } from '@shared/ui';
import {
  ComprobanteDetalleDto,
  OrdenPorFacturarDto,
  PropuestaDto,
  RemitoPorFacturarDto,
} from '../data-access/models/comprobante.dto';
import { comprobanteDePrueba } from '../data-access/comprobante.fixture';
import ComprobanteFormPage from './comprobante-form-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

const PROVEEDOR = {
  id: 4,
  razonSocial: 'Cristalería del Sur S.A.',
  cuit: '30500529446',
  condicionTributaria: 'IVA',
  plazoEntregaDias: 7,
  montoMinimoCompra: 0,
  activo: true,
};
const PROPUESTA: PropuestaDto = {
  letra: 'A',
  toleranciaTotal: 100,
  tasaInteresMoraAnual: 36,
  condicionPago: null,
};
const CONDICION = {
  condicionPagoId: 2,
  condicionPago: '30 y 60 días',
  cantidadCuotas: 2,
  diasPrimeraCuota: 30,
  diasEntreCuotas: 30,
  tasaInteresMoraAnual: 36,
};
const ITEM = {
  lineaOrdenId: 1,
  varianteId: 10,
  codigoSku: 'CRI-077',
  productoId: 1,
  producto: 'Copa de vino',
  color: null,
  material: null,
  tamanio: null,
  pendiente: 10,
  maximo: 10,
  precioUnitario: 100,
  precioMaximo: 105,
};
const ORDEN: OrdenPorFacturarDto = {
  id: 77,
  numeroOrden: 'OC-2026-0014',
  estado: 'ENVIADA',
  fechaEmision: '2026-12-02',
  ...CONDICION,
  tipo: 'BIEN',
  lineas: [ITEM],
};
const REMITO: RemitoPorFacturarDto = {
  id: 9,
  numeroRemito: '0001-00004521',
  fechaRecepcion: '2026-12-05',
  ordenes: [
    {
      id: 77,
      numeroOrden: 'OC-2026-0014',
      estado: 'ENVIADA',
      fechaEmision: '2026-12-02',
      ...CONDICION,
    },
  ],
  lineas: [{ ...ITEM, pendiente: 8, maximo: null, ordenId: 77 }],
};

async function crear(permisos: Permiso[], url = '/compras/facturas/nueva') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'compras/facturas/nueva', component: ComprobanteFormPage },
          { path: 'compras/facturas/:id/ver', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      {
        provide: AuthStore,
        useValue: {
          puede: (p: Permiso) => permisos.includes(p),
          autenticado: () => true,
          limpiar: () => undefined,
        },
      },
      { provide: ToastService, useValue: { exito: vi.fn(), error: vi.fn() } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = () => harness.routeNativeElement as HTMLElement;
  const texto = () => raiz().textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string) =>
    [...raiz().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === nombre,
    );
  const pulsar = async (nombre: string) => {
    boton(nombre)!.click();
    await esperar();
  };
  const escribir = async (control: string, valor: string, indice = 0) => {
    const campo = raiz().querySelectorAll<HTMLInputElement>(`[formControlName="${control}"]`)[
      indice
    ];
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    campo.dispatchEvent(new Event('blur'));
    await esperar();
  };
  const elegir = async (control: string, url: string, datos: unknown[], opcion: string) => {
    const combo = raiz().querySelector<HTMLInputElement>(
      `[formControlName="${control}"] input[role="combobox"]`,
    )!;
    combo.focus();
    combo.value = 'c';
    combo.dispatchEvent(new Event('input', { bubbles: true }));
    const esBusqueda = (r: HttpRequest<unknown>) =>
      r.url === url && r.params.get('tamanio') !== '1';
    let busquedas = backend.match(esBusqueda);
    for (let intento = 0; busquedas.length === 0 && intento < 40; intento++) {
      await esperar(50);
      busquedas = backend.match(esBusqueda);
    }
    backend
      .match((r) => r.url === url && r.params.get('tamanio') === '1')
      .forEach((r) => r.flush({ datos: [], total: datos.length, pagina: 1, tamanio: 1 }));
    busquedas[0].flush({ datos, total: datos.length, pagina: 1, tamanio: 6 });
    await esperar();
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((o) => o.textContent?.includes(opcion))!
      .click();
    await esperar();
  };
  const conProveedor = async () => {
    await elegir('proveedorId', 'proveedores', [PROVEEDOR], PROVEEDOR.razonSocial);
    backend
      .expectOne((r) => r.url === 'comprobantes-proveedor/propuesta')
      .flush({ datos: PROPUESTA });
    await esperar();
  };
  /** Numeración e importes del comprobante, con el neto de las líneas. */
  const importes = async (neto: string) => {
    await escribir('puntoVenta', '1');
    await escribir('numero', '1234');
    await escribir('importeNeto', neto);
    await escribir('importeExento', '0');
    await escribir('importeIva', '0');
    await escribir('importePercepciones', '0');
  };
  const registrar = async () => {
    raiz().querySelector('form')!.dispatchEvent(new Event('submit'));
    await esperar();
  };
  const altas = () =>
    backend.match((r) => r.method === 'POST' && r.url === 'comprobantes-proveedor');
  return {
    backend,
    texto,
    boton,
    pulsar,
    escribir,
    elegir,
    conProveedor,
    importes,
    registrar,
    altas,
  };
}

describe('Alta de una factura de proveedor', () => {
  it('antes que el remito, invoca la orden y precarga lo que falta consumir', async () => {
    const f = await crear(['compras:gestionar']);
    await f.conProveedor();
    await f.pulsar('Orden');
    await f.elegir(
      'ordenId',
      'comprobantes-proveedor/ordenes-por-facturar',
      [ORDEN],
      'OC-2026-0014',
    );
    await f.importes('1000');
    await f.registrar();
    const [alta] = f.altas();
    expect(alta.request.body).toMatchObject({
      proveedorId: 4,
      letra: 'A',
      puntoVenta: 1,
      numero: 1234,
      ordenId: 77,
      recepcionIds: [],
      condicionPagoId: null,
      importeTotal: 1000,
      lineas: [{ lineaOrdenId: 1, varianteId: 10, cantidad: 10, precioUnitario: 100 }],
      motivoAprobacion: null,
    });
    alta.flush({ datos: { id: 50 } as ComprobanteDetalleDto });
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/compras/facturas/50/ver');
  });

  it('después del remito, invoca los remitos y precarga lo que declaran', async () => {
    const f = await crear(['compras:gestionar']);
    await f.conProveedor();
    await f.pulsar('Remitos');
    await f.elegir(
      'recepcionIds',
      'comprobantes-proveedor/remitos-por-facturar',
      [REMITO],
      '0001-00004521',
    );
    await f.importes('800');
    await f.registrar();
    expect(f.altas()[0].request.body).toMatchObject({
      ordenId: null,
      recepcionIds: [9],
      lineas: [{ lineaOrdenId: 1, cantidad: 8, precioUnitario: 100 }],
    });
  });

  it('de servicios, invoca la orden', async () => {
    const f = await crear(['compras:gestionar']);
    await f.conProveedor();
    await f.pulsar('Orden');
    await f.elegir(
      'ordenId',
      'comprobantes-proveedor/ordenes-por-facturar',
      [{ ...ORDEN, tipo: 'SERVICIO' }],
      'OC-2026-0014',
    );
    await f.importes('1000');
    await f.registrar();
    expect(f.altas()[0].request.body).toMatchObject({ ordenId: 77, recepcionIds: [] });
  });

  it('con un precio sobre la tolerancia y sin el permiso, no se registra', async () => {
    const f = await crear(['compras:gestionar']);
    await f.conProveedor();
    await f.pulsar('Orden');
    await f.elegir(
      'ordenId',
      'comprobantes-proveedor/ordenes-por-facturar',
      [ORDEN],
      'OC-2026-0014',
    );
    await f.escribir('precioUnitario', '120');
    await f.importes('1200');
    expect(f.texto()).toContain('La sesión no tiene el permiso para aprobar tolerancias');
    await f.registrar();
    expect(f.altas()).toHaveLength(0);
  });

  it('con el permiso, exige el motivo y registra con aprobación', async () => {
    const f = await crear(['compras:gestionar', 'compras:aprobar-tolerancia']);
    await f.conProveedor();
    await f.pulsar('Orden');
    await f.elegir(
      'ordenId',
      'comprobantes-proveedor/ordenes-por-facturar',
      [ORDEN],
      'OC-2026-0014',
    );
    await f.escribir('precioUnitario', '120');
    await f.importes('1200');
    expect(f.boton('Registrar con aprobación')).toBeDefined();
    await f.registrar();
    expect(f.altas()).toHaveLength(0);
    await f.escribir('motivoAprobacion', 'Aumento acordado con el proveedor.');
    await f.registrar();
    expect(f.altas()[0].request.body).toMatchObject({
      motivoAprobacion: 'Aumento acordado con el proveedor.',
    });
  });

  it('el registro sin orden se ofrece solo con su permiso', async () => {
    const f = await crear(['compras:gestionar']);
    expect(f.texto()).not.toContain('Registrar sin orden');
  });
});

describe('Alta de una nota de crédito', () => {
  it('desde una factura observada, propone las unidades de más con su letra', async () => {
    const f = await crear(['compras:gestionar'], '/compras/facturas/nueva?factura=50');
    f.backend.expectOne('comprobantes-proveedor/50').flush({ datos: comprobanteDePrueba() });
    await esperar();
    f.backend
      .match((r) => r.url === 'comprobantes-proveedor/propuesta')
      .forEach((r) => r.flush({ datos: PROPUESTA }));
    await esperar();
    await f.importes('200');
    await f.registrar();
    const [alta] = f.backend.match((r) => r.url === 'comprobantes-proveedor/notas-credito');
    expect(alta.request.body).toMatchObject({
      facturaId: 50,
      importeTotal: 200,
      lineas: [{ lineaFacturaId: 500, cantidad: 2, precioUnitario: 100, importe: null }],
    });
  });
});
