import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { comoDia, diaMas } from '../data-access/cuotas-edicion';
import { VentaDetalleDto } from '../data-access/models/ventas.dto';
import VentaEditarPage from './venta-editar-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

const HOY = new Date();

function venta(cambios: Partial<VentaDetalleDto> = {}): VentaDetalleDto {
  return {
    id: 430,
    numero: 'V-00430',
    fecha: HOY.toISOString(),
    estado: 'ENTREGADA',
    estadoFacturacion: 'SIN_FACTURAR',
    canal: 'MOSTRADOR',
    medioPago: 'EFECTIVO',
    totalNeto: 18000,
    unidades: 3,
    vendedor: 'lgomez',
    cliente: null,
    motivoRechazoFactura: null,
    totalBruto: 18000,
    totalDescuentos: 0,
    totalImpuestos: 3123.97,
    totalEnvio: 0,
    preciosIncluyenIva: true,
    cobroEnProceso: false,
    cobro: null,
    cobrado: 18000,
    diferenciaDeCobro: 0,
    version: 2,
    edicion: { editable: true, motivo: null, hasta: HOY.toISOString() },
    ediciones: [],
    reintegrado: 0,
    arrepentimiento: null,
    receptor: {
      cuit: null,
      razonSocial: null,
      condicionIva: null,
      tipoDocumento: null,
      numeroDocumento: null,
      domicilio: null,
    },
    clienteMayoristaId: null,
    entrega: null,
    lineas: [
      {
        id: 1,
        varianteId: 3,
        productoId: 1,
        producto: 'Copa de vino',
        codigoSku: 'CRI-077-AMB-350',
        color: 'Ámbar',
        material: null,
        tamanio: '350 ml',
        cantidad: 3,
        precioUnitarioVendido: 6000,
        descuentoAplicado: 0,
        subtotal: 18000,
        alicuotaIva: 21,
        estado: 'VIGENTE',
        cantidadDevuelta: 0,
      },
    ],
    cuotas: [],
    comprobantes: [],
    ...cambios,
  };
}

/** Venta mayorista de dos cuotas, la primera cobrada. */
function mayorista(): VentaDetalleDto {
  return venta({
    canal: 'VENTA_MANUAL_MAYORISTA',
    medioPago: 'TRANSFERENCIA',
    cliente: 'Ferretería Del Paraná S.R.L.',
    clienteMayoristaId: 5,
    cobrado: 8000,
    cuotas: [
      {
        id: 7,
        numeroCuota: 1,
        importe: 8000,
        importeCobrado: 8000,
        importeAcreditado: 0,
        saldo: 0,
        fechaVencimiento: comoDia(HOY),
        fechaPago: HOY.toISOString(),
        vencida: false,
      },
      {
        id: 8,
        numeroCuota: 2,
        importe: 10000,
        importeCobrado: 0,
        importeAcreditado: 0,
        saldo: 10000,
        fechaVencimiento: diaMas(HOY, 30),
        fechaPago: null,
        vencida: false,
      },
    ],
  });
}

async function crear(inicial: VentaDetalleDto = venta(), telefono = false) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas/:id/editar', component: VentaEditarPage },
          { path: 'ventas/:id', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: () => true, limpiar: () => undefined } },
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: telefono, breakpoints: {} }) },
      },
    ],
  });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/430/editar');
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const responder = async (datos: VentaDetalleDto) => {
    backend.expectOne('ventas/430').flush({ datos });
    await esperar();
    if (!datos.edicion.editable) return;
    for (const pendiente of backend.match((r) => r.method === 'GET')) {
      if (pendiente.cancelled) continue;
      const lista = (filas: unknown[]) =>
        pendiente.flush({ datos: filas, total: filas.length, pagina: 1, tamanio: 100 });
      switch (pendiente.request.url) {
        case 'datos-fiscales':
          pendiente.flush({
            datos: {
              alicuotaIvaGeneral: 21,
              preciosIncluyenIva: true,
              montoMaximoTicket: null,
              montoIdentificacionConsumidorFinal: 10_000_000,
            },
          });
          break;
        case 'medios-de-pago':
          lista([
            { id: 1, nombre: 'EFECTIVO', requiereProcesamiento: false },
            { id: 2, nombre: 'DEBITO', requiereProcesamiento: true },
            { id: 4, nombre: 'TRANSFERENCIA', requiereProcesamiento: false },
          ]);
          break;
        case 'canales-de-venta':
          lista([{ id: 1, nombre: 'MOSTRADOR', requiereEnvio: false }]);
          break;
        case 'stock':
          expect(pendiente.request.params.get('varianteIds')).toBe('3');
          lista([{ varianteId: 3, disponible: 1, pendientePago: 0, precioVigente: 6500 }]);
          break;
        default:
          expect(pendiente.request.url).toBe('ventas/mayoristas/5/cuenta-corriente');
          pendiente.flush({
            datos: {
              clienteId: 5,
              limiteCredito: 12000,
              deuda: 10000,
              creditoDisponible: 2000,
              plazoPagoDefault: 30,
              suspendido: false,
            },
          });
      }
    }
    await esperar();
    await esperar();
  };
  await responder(inicial);

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === nombre) as
      HTMLButtonElement | undefined;
  const pulsar = async (nombre: string) => {
    boton(nombre)!.click();
    await esperar();
  };
  const cambiar = async (selector: string, valor: string, evento = 'change') => {
    const campo = raiz.querySelector(selector) as HTMLInputElement;
    campo.value = valor;
    campo.dispatchEvent(new Event(evento, { bubbles: true }));
    await esperar();
    // La cantidad puede cambiar la promoción de la línea
    backend
      .match((r) => r.url === 'ventas/descuento-vigente')
      .forEach((r) => r.flush({ datos: { varianteId: 3, cantidad: 1, descuento: null } }));
    await esperar();
  };
  const escribirMotivo = (motivo: string) => cambiar('#motivo-edicion', motivo, 'input');
  return { backend, raiz, texto, boton, pulsar, cambiar, escribirMotivo, responder };
}

describe('VentaEditarPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra la venta con sus datos y el total cobrado', async () => {
    const { texto, raiz } = await crear();
    expect(raiz.querySelector('h1')?.textContent).toBe('Editar venta V-00430');
    expect(texto()).toContain('Venta en mostrador del');
    expect(texto()).toContain('cobrada por $18.000');
    expect(texto()).not.toContain('A devolver');
    // El mostrador no envía: la venta no ofrece una entrega
    expect(raiz.querySelector('app-datos-entrega')).toBeNull();
  });

  it('conserva el correo electrónico y el documento del destinatario', async () => {
    const entrega = {
      nombreDestinatario: 'Ana Duarte',
      telefonoContacto: null,
      emailDestinatario: 'ana@ejemplo.com',
      tipoDocumento: 'DNI' as const,
      numeroDocumento: '30111222',
      direccion: {
        calle: 'San Martín',
        numero: '100',
        piso: null,
        departamento: null,
        codigoPostal: '2000',
        localidad: 'Rosario',
        provincia: 'SANTA_FE' as const,
      },
    };
    const f = await crear(venta({ canal: 'REDES_SOCIALES', estado: 'COMPLETADA', entrega }));
    await f.cambiar('.linea-venta__cantidad', '2');
    await f.escribirMotivo('Se llevó dos copas.');
    await f.pulsar('Guardar cambios');
    const solicitud = f.backend.expectOne((r) => r.method === 'PUT' && r.url === 'ventas/430');
    expect(solicitud.request.body.entrega).toEqual(entrega);
    solicitud.flush({ datos: venta() });
    await esperar();
  });

  it('informa la diferencia de dinero y guarda los datos completos con su versión', async () => {
    const f = await crear();
    await f.cambiar('.linea-venta__cantidad', '2');
    expect(f.texto()).toContain('Cantidad registrada: 3');
    expect(f.texto()).toMatch(/A devolver\s*\$6\.000/);

    await f.escribirMotivo(' Se llevaron dos copas. ');
    await f.pulsar('Guardar cambios');
    const solicitud = f.backend.expectOne((r) => r.method === 'PUT' && r.url === 'ventas/430');
    expect(solicitud.request.body).toMatchObject({
      version: 2,
      motivo: 'Se llevaron dos copas.',
      medioPago: 'EFECTIVO',
      lineas: [{ varianteId: 3, cantidad: 2, precioUnitario: 6000, descuentoAplicado: 0 }],
      totalEnvio: 0,
      entrega: null,
      cuotas: null,
      autorizaExcesoCredito: false,
    });
    solicitud.flush({ datos: venta() });
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/ventas/430');
  });

  it('exige el motivo y, en teléfono, muestra la pestaña que lo contiene', async () => {
    const f = await crear(venta(), true);
    await f.pulsar('Guardar cambios');
    expect(f.texto()).toContain('Campo obligatorio.');
    const activa = f.raiz.querySelector('[role="tab"][aria-selected="true"]');
    expect(activa?.textContent).toContain('Cambios');
  });

  it('RNS-VENTA-07: una venta que no admite modificaciones informa el motivo', async () => {
    const f = await crear(
      venta({ edicion: { editable: false, motivo: 'FACTURADA', hasta: null } }),
    );
    expect(f.texto()).toContain('La venta no admite modificaciones');
    expect(f.texto()).toContain('La venta está facturada y se corrige con una nota de crédito.');
    expect(f.boton('Guardar cambios')).toBeUndefined();
  });

  it('si la venta se modificó durante la edición, ofrece consultar sus datos actuales', async () => {
    const f = await crear();
    await f.escribirMotivo('Corrección.');
    await f.pulsar('Guardar cambios');
    f.backend
      .expectOne((r) => r.method === 'PUT')
      .flush(
        { status: 409, code: 'VENTA_MODIFICADA', mensaje: 'Rechazo.' },
        { status: 409, statusText: 'Error' },
      );
    await esperar();
    expect(f.texto()).toContain('La venta se modificó durante la edición.');
    await f.pulsar('Consultar los datos actuales');
    await f.responder(venta({ version: 3 }));
    expect(f.texto()).not.toContain('La venta se modificó durante la edición.');
  });

  it('una venta cobrada con tarjeta conserva su medio de pago', async () => {
    const f = await crear(venta({ medioPago: 'DEBITO' }));
    expect(f.texto()).toContain(
      'Débito. No se modifica porque el cobro lo realizó el procesador de pagos.',
    );
  });

  it('venta mayorista: ajusta la cuota impaga y pide autorizar el exceso de crédito', async () => {
    const f = await crear(mayorista());
    expect(f.texto()).toContain('Venta mayorista del');
    await f.cambiar('.linea-venta__cantidad', '4');
    expect(f.texto()).toContain('La venta supera el crédito disponible del cliente.');
    (f.raiz.querySelector('.editar__autorizar input') as HTMLInputElement).click();
    await f.escribirMotivo('Se agregó una copa.');
    await f.pulsar('Guardar cambios');
    const solicitud = f.backend.expectOne((r) => r.method === 'PUT');
    expect(solicitud.request.body).toMatchObject({
      receptor: null,
      entrega: null,
      cuotas: [{ importe: 16000, fechaVencimiento: diaMas(HOY, 30) }],
      autorizaExcesoCredito: true,
    });
    solicitud.flush({ datos: mayorista() });
    await esperar();
  });
});
