import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DialogoService } from '@shared/ui';
import { AcreditacionDto } from '../data-access/models/ventas.dto';
import NotaCreditoPage from './nota-credito-page';

@Component({ template: '' })
class Vacio {}

const esperar = async () => {
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
};

function acreditacion(cambios: Partial<AcreditacionDto> = {}): AcreditacionDto {
  return {
    ventaId: 432,
    venta: 'V-00432',
    motivo: null,
    comprobante: {
      id: 9,
      tipo: 'FACTURA',
      letra: 'B',
      denominacion: 'Factura B 0003-00001188',
      fechaEmision: '2026-12-06T14:06:00.000Z',
      importeTotal: 45000,
      importeIva: 7809.92,
      cuitReceptor: null,
      razonSocialReceptor: 'Luciana Ferreyra',
      tipoDocumentoReceptor: 'DNI',
      numeroDocumentoReceptor: '28456789',
    },
    saldo: 45000,
    arrepentimiento: { dias: 10, hasta: '2026-12-16', vigente: true },
    lineas: [
      {
        lineaVentaId: 1,
        producto: 'Copa de vino',
        codigoSku: 'CRI-077-AMB-350',
        color: 'Ámbar',
        material: null,
        tamanio: null,
        cantidad: 4,
        devueltas: 0,
        enTramite: 0,
        importe: 40000,
        importeAcreditado: 0,
        alicuotaIva: 21,
      },
    ],
    envio: { importe: 5000, acreditado: 0, alicuotaIva: 21 },
    formasReintegro: ['REINTEGRO_PROCESADOR', 'DINERO_EFECTIVO', 'TRANSFERENCIA_BANCARIA'],
    reintegrable: 45000,
    cuotasPendientes: [],
    ...cambios,
  };
}

async function crear(datos = acreditacion()) {
  const confirmar = vi.fn(() => of(true));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas/:id/nota-de-credito', component: NotaCreditoPage },
          { path: 'ventas/:id', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: DialogoService, useValue: { confirmar } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/432/nota-de-credito');
  await esperar();
  backend.expectOne('comprobantes/nota-credito/venta/432').flush({ datos });
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const pulsar = async (nombre: string) => {
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === nombre)!.click();
    await esperar();
  };
  const poner = async (selector: string, valor: string, evento = 'change') => {
    const campo = raiz.querySelector(selector) as HTMLInputElement;
    campo.value = valor;
    campo.dispatchEvent(new Event(evento));
    await esperar();
  };
  const campo = (etiqueta: string) =>
    raiz.querySelector(`input[aria-label^="${etiqueta}"]`) as HTMLInputElement;
  return { backend, confirmar, texto, pulsar, poner, campo };
}

describe('NotaCreditoPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('acredita las unidades devueltas y, por el arrepentimiento, el envío', async () => {
    const { backend, confirmar, texto, pulsar, poner, campo } = await crear();
    expect(texto()).toContain(
      'Sobre la Factura B 0003-00001188 del 06/12/2026, por $45.000. Receptor: Luciana Ferreyra, DNI 28456789.',
    );

    await poner('input[aria-label^="Unidades devueltas"]', '1');
    await poner('select[formcontrolname="motivo"]', 'CAMBIO_OPINION');
    expect(campo('Unidades que vuelven al stock').value).toBe('1');
    expect(texto()).toContain(
      'La venta admite arrepentimiento hasta el 16/12/2026 y corresponde acreditarlo.',
    );
    expect(texto()).toMatch(/Productos\s*\$10\.000/);
    expect(texto()).toMatch(/Saldo resultante\s*\$30\.000/);

    await pulsar('Emitir nota de crédito');
    expect(confirmar).toHaveBeenCalled();
    const solicitud = backend.expectOne('comprobantes/nota-credito');
    expect(solicitud.request.body).toEqual({
      clase: 'DEVOLUCION',
      ventaId: 432,
      motivo: 'CAMBIO_OPINION',
      detalle: null,
      formaReintegro: 'REINTEGRO_PROCESADOR',
      lineas: [{ lineaVentaId: 1, cantidad: 1, cantidadAlStock: 1 }],
      acreditaEnvio: true,
    });
    solicitud.flush({ datos: { id: 10, tipoAutorizacion: 'CAE' } });
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/ventas/432');
  });

  it('un producto defectuoso no vuelve al stock ni acredita el envío', async () => {
    const { texto, poner, campo } = await crear();
    await poner('input[aria-label^="Unidades devueltas"]', '2');
    await poner('select[formcontrolname="motivo"]', 'DEFECTO_FABRICACION');
    expect(campo('Unidades que vuelven al stock').value).toBe('0');
    expect(texto()).toMatch(/Saldo resultante\s*\$25\.000/);
  });

  it('no emite la nota sin unidades devueltas ni con más unidades que las vendidas', async () => {
    const { texto, pulsar, poner, campo } = await crear();
    await poner('input[aria-label^="Unidades devueltas"]', '5');
    expect(campo('Unidades devueltas').value).toBe('0');
    await pulsar('Emitir nota de crédito');
    expect(texto()).toContain('Corresponde indicar al menos una unidad devuelta.');
  });

  it('un ajuste exige el concepto, el importe y el detalle', async () => {
    const { backend, texto, pulsar, poner } = await crear();
    await pulsar('Descuento o ajuste');
    await pulsar('Emitir nota de crédito');
    expect(texto()).toContain('3 campos requieren corrección.');

    await poner('select[formcontrolname="motivo"]', 'BONIFICACION');
    await poner('input[formcontrolname="importe"]', '2500', 'input');
    await poner('textarea[formcontrolname="detalle"]', 'Faltante de un envase.', 'input');
    await pulsar('Efectivo');
    await pulsar('Emitir nota de crédito');
    const solicitud = backend.expectOne('comprobantes/nota-credito');
    expect(solicitud.request.body).toEqual({
      clase: 'AJUSTE',
      ventaId: 432,
      motivo: 'BONIFICACION',
      detalle: 'Faltante de un envase.',
      formaReintegro: 'DINERO_EFECTIVO',
      importe: 2500,
    });
    solicitud.flush(
      { status: 409, code: 'COMPROBANTE_NOTA_EXCEDE_ORIGINAL', mensaje: 'Excede.' },
      { status: 409, statusText: 'Error' },
    );
    await esperar();
    expect(texto()).toContain('La nota de crédito no se emitió.');
  });

  it('CUOTA: en una venta a crédito descuenta las cuotas sin cobrar y no pide el reintegro', async () => {
    const { texto, poner } = await crear(
      acreditacion({
        arrepentimiento: null,
        cuotasPendientes: [{ numeroCuota: 2, fechaVencimiento: '2026-12-27', saldo: 35000 }],
      }),
    );
    await poner('input[aria-label^="Unidades devueltas"]', '1');
    expect(texto()).toMatch(/Se acredita en la cuota 2\s*-\$10\.000/);
    expect(texto()).toMatch(/A devolver al cliente\s*\$0/);
    expect(texto()).not.toContain('Reintegro al cliente');
  });

  it('informa por qué la venta no admite una nota de crédito', async () => {
    const { texto } = await crear(acreditacion({ motivo: 'SIN_FACTURA', comprobante: null }));
    expect(texto()).toContain('La venta no admite una nota de crédito');
  });
});
