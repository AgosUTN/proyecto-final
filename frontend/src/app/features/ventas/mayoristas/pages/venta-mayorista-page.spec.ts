import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ToastService } from '@shared/ui';
import { diaDeHoy, sumarDias } from '../data-access/cuotas';
import {
  CuentaCorrienteDto,
  DatosFiscalesDto,
  VarianteDto,
} from '../data-access/models/ventas-mayoristas.dto';
import VentaMayoristaPage from './venta-mayorista-page';

@Component({ template: '' })
class Vacio {}

/** Vencimientos que propone la pantalla con un plazo de 30 días. */
const HOY = diaDeHoy();
const EN_30_DIAS = sumarDias(HOY, 30);
const EN_60_DIAS = sumarDias(HOY, 60);
const comoFecha = (dia: string) => dia.split('-').reverse().join('/');

/**
 * Deja correr la navegación, los efectos y la detección de cambios sin esperar las solicitudes pendientes. El segundo
 * turno da lugar a la detección de cambios que se programa cuando un recurso recibe su respuesta.
 */
const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function variante(cambios: Partial<VarianteDto> = {}): VarianteDto {
  return {
    varianteId: 3,
    productoId: 1,
    producto: 'Copa de vino',
    codigoSku: 'CRI-077-AMB-350',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    categoria: 'Cristalería',
    activo: true,
    disponible: 40,
    reservada: 0,
    pendientePago: 0,
    pendiente: 0,
    totalProducto: 40,
    stockMinimoProducto: 0,
    nivel: null,
    ultimaActualizacion: '2026-11-28T19:42:00.000Z',
    precioVigente: 4500,
    ...cambios,
  };
}

const FISCALES: DatosFiscalesDto = {
  cuit: '30712345671',
  razonSocial: 'Bazar de prueba S.R.L.',
  domicilioComercial: null,
  ingresosBrutos: null,
  inicioActividades: null,
  condicionIva: 'RESPONSABLE_INSCRIPTO',
  puntoVenta: 1,
  alicuotaIvaGeneral: 21,
  preciosIncluyenIva: true,
  montoMaximoTicket: null,
  montoIdentificacionConsumidorFinal: 10_000_000,
  completos: true,
  fechaUltimaModificacion: '2026-11-28T19:42:00.000Z',
};

function cuenta(cambios: Partial<CuentaCorrienteDto> = {}): CuentaCorrienteDto {
  return {
    clienteMayoristaId: 5,
    razonSocial: 'Ferretería Del Paraná SRL',
    cuit: '30712345678',
    activo: true,
    condicionIva: 'RESPONSABLE_INSCRIPTO',
    plazoPagoDefault: 30,
    limiteCredito: 100000,
    deuda: 20000,
    creditoDisponible: 80000,
    suspendido: false,
    cuotasPendientes: [],
    ...cambios,
  };
}

async function crear(datos: CuentaCorrienteDto = cuenta()) {
  const exito = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas/mayoristas', component: Vacio },
          { path: 'ventas/mayoristas/:id', component: Vacio },
          { path: 'ventas/mayoristas/:id/venta', component: VentaMayoristaPage },
          { path: 'login', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: () => true, limpiar: () => undefined } },
      { provide: ToastService, useValue: { exito } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/mayoristas/5/venta');
  await esperar();
  const responderCuenta = async (respuesta: CuentaCorrienteDto = datos) => {
    backend.expectOne('ventas/mayoristas/5/cuenta-corriente').flush({ datos: respuesta });
    await esperar();
  };
  await responderCuenta();
  backend
    .expectOne('clientes-mayoristas/5')
    .flush({ datos: { id: 5, direccionEntrega: { provincia: 'CORDOBA' } } });
  backend.expectOne('datos-fiscales').flush({ datos: FISCALES });
  backend
    .expectOne((r) => r.url === 'medios-de-pago')
    .flush({
      datos: [
        { id: 1, nombre: 'EFECTIVO', requiereProcesamiento: false, comisionPorcentaje: 0 },
        { id: 2, nombre: 'DEBITO', requiereProcesamiento: true, comisionPorcentaje: 0 },
        { id: 3, nombre: 'CREDITO', requiereProcesamiento: true, comisionPorcentaje: 0 },
        { id: 4, nombre: 'TRANSFERENCIA', requiereProcesamiento: false, comisionPorcentaje: 0 },
      ],
      total: 4,
      pagina: 1,
      tamanio: 100,
    });
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.includes(nombre)) as
      HTMLButtonElement | undefined;
  const pulsar = async (nombre: string) => {
    boton(nombre)!.click();
    await esperar();
  };
  const campos = (selector: string) =>
    [...raiz.querySelectorAll(selector)] as (HTMLInputElement | HTMLSelectElement)[];
  const cambiar = async (selector: string, valor: string, indice = 0) => {
    const campo = campos(selector)[indice];
    campo.value = valor;
    campo.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar();
  };
  const marcar = async (nombre: string) => {
    const casilla = [...raiz.querySelectorAll('label.check')]
      .find((l) => l.textContent?.includes(nombre))!
      .querySelector('input') as HTMLInputElement;
    casilla.click();
    await esperar();
  };
  /** Agrega una variante con el buscador, como lo hace la persona. */
  const agregar = async (v: VarianteDto = variante()) => {
    const buscador = raiz.querySelector('input[role="combobox"]') as HTMLInputElement;
    buscador.focus();
    buscador.value = 'copa';
    buscador.dispatchEvent(new Event('input', { bubbles: true }));
    await esperar(350);
    // El selector pide una sola vez el total de variantes, para «Abrir la lista completa»
    backend
      .match((r) => r.url === 'stock' && r.params.get('tamanio') === '1')
      .forEach((r) => r.flush({ datos: [], total: 1, pagina: 1, tamanio: 1 }));
    backend
      .expectOne((r) => r.url === 'stock' && r.params.get('tamanio') !== '1')
      .flush({ datos: [v], total: 1, pagina: 1, tamanio: 12 });
    await esperar();
    (document.querySelector('[role="option"]') as HTMLElement).click();
    await esperar();
  };
  const alta = () => backend.expectOne('ventas/mayoristas');

  return {
    backend,
    raiz,
    exito,
    responderCuenta,
    texto,
    boton,
    pulsar,
    campos,
    cambiar,
    marcar,
    agregar,
    alta,
  };
}

describe('VentaMayoristaPage', () => {
  afterEach(() => {
    const backend = TestBed.inject(HttpTestingController);
    // Las propuestas de envío sin responder no cambian lo que se registra
    backend.match((r) => r.url === 'tarifas-de-envio/propuesta');
    backend.verify();
  });

  it('TARIFA_ENVIO: propone el costo de envío de la provincia de entrega y respeta el que se informa', async () => {
    const { backend, texto, agregar, cambiar, pulsar, alta } = await crear();
    const propuesta = (total: number) =>
      backend.expectOne(
        (r) =>
          r.url === 'tarifas-de-envio/propuesta' &&
          r.params.get('provincia') === 'CORDOBA' &&
          r.params.get('totalSinEnvio') === String(total),
      );
    await esperar(350);
    propuesta(0).flush({
      datos: {
        provincia: 'CORDOBA',
        importe: 3200,
        envioGratis: false,
        diasEntrega: 5,
        fechaEntregaEstimada: '2026-12-18',
      },
    });
    await esperar();
    const envio = document.querySelector<HTMLInputElement>('input[name="envio"]')!;
    expect(envio.value).toBe('3.200');
    expect(texto()).toContain('Tarifa de Córdoba: $3.200.');

    await agregar();
    await esperar(350);
    backend.match((r) => r.url === 'tarifas-de-envio/propuesta');
    await cambiar('input[name="envio"]', '1500');
    expect(texto()).toContain('Se informó otro costo.');
    await cambiar('.linea-venta__cantidad', '10');
    await esperar(350);
    propuesta(45000).flush({
      datos: {
        provincia: 'CORDOBA',
        importe: 0,
        envioGratis: true,
        diasEntrega: 5,
        fechaEntregaEstimada: '2026-12-18',
      },
    });
    await esperar();
    expect(envio.value).toBe('1.500');

    await pulsar('Efectivo');
    await pulsar('Registrar venta');
    const solicitud = alta();
    expect(solicitud.request.body).toMatchObject({ totalEnvio: 1500 });
    solicitud.flush({ datos: { id: 12, numero: 'V-00012' } });
    await esperar();
  });

  it('CUU7.4: registra la venta con la cuota que propone el plazo del cliente', async () => {
    const { texto, agregar, cambiar, pulsar, boton, alta, exito } = await crear();
    expect(texto()).toContain(
      'Venta a Ferretería Del Paraná SRL, con un crédito disponible de $80.000.',
    );
    expect(texto()).toContain('La venta no tiene productos');
    // La venta mayorista no admite los medios con procesamiento
    expect(texto()).toContain('Efectivo');
    expect(texto()).not.toMatch(/d.bito|cr.dito$/i);
    expect(boton('Débito')).toBeUndefined();

    await agregar();
    await cambiar('.linea-venta__cantidad', '10');
    expect(texto()).toContain('Una cuota a 30 días, según el plazo del cliente');
    expect(texto()).toContain(comoFecha(EN_30_DIAS));
    expect(texto()).toContain('Pendiente de cobro');
    expect(texto()).toMatch(/A crédito en esta venta\s*\$45\.000/);
    expect(texto()).toMatch(/Crédito restante\s*\$35\.000/);

    await pulsar('Registrar venta por $45.000');
    const solicitud = alta();
    expect(solicitud.request.body).toEqual({
      clienteMayoristaId: 5,
      medioPago: 'TRANSFERENCIA',
      lineas: [{ varianteId: 3, cantidad: 10, precioUnitario: null, descuentoAplicado: 0 }],
      totalEnvio: 0,
      cuotas: null,
      autorizaExcesoCredito: false,
    });
    solicitud.flush({ datos: { id: 12, numero: 'V-00012' } });
    await esperar();

    expect(exito).toHaveBeenCalledWith('Venta V-00012 registrada.');
    expect(TestBed.inject(Router).url).toBe('/ventas/mayoristas/5');
  });

  it('RNS-VENTA-09 y RNS-VENTA-15: envía el precio específico, el descuento y el costo de envío', async () => {
    const { texto, agregar, cambiar, pulsar, boton, alta } = await crear();
    await agregar();
    await cambiar('.linea-venta__cantidad', '10');
    await cambiar('.linea-venta__precio', '4000');
    await cambiar('.linea-venta__descuento', '10');
    await cambiar('input[name="envio"]', '2500');
    // El campo queda asociado con su etiqueta
    const envio = document.querySelector<HTMLInputElement>('input[name="envio"]')!;
    expect(document.querySelector(`label[for="${envio.id}"]`)?.textContent).toContain(
      'Costo de envío',
    );
    await pulsar('Efectivo');

    expect(texto()).toContain('Lista $4.500');
    expect(texto()).toMatch(/Envío\s*\$2\.500/);
    expect(boton('Registrar venta por $38.500')).toBeDefined();

    await pulsar('Registrar venta por $38.500');
    const solicitud = alta();
    expect(solicitud.request.body).toMatchObject({
      medioPago: 'EFECTIVO',
      lineas: [{ varianteId: 3, cantidad: 10, precioUnitario: 4000, descuentoAplicado: 10 }],
      totalEnvio: 2500,
    });
    solicitud.flush({ datos: { id: 12, numero: 'V-00012' } });
    await esperar();
  });

  it('RNS-CUO-08: pacta las cuotas y no registra la venta si no suman el total', async () => {
    const { backend, texto, agregar, cambiar, pulsar, marcar, campos, alta } = await crear();
    await agregar();
    await cambiar('.linea-venta__cantidad', '10');

    await pulsar('Pactar cuotas');
    await cambiar('.linea-venta__precio', '15000', 1);
    // Los importes editables se muestran con separador de miles
    expect(campos('.linea-venta__precio').map((c) => c.value)).toEqual(['4.500', '15.000']);
    expect(texto()).toContain('Falta pactar $30.000 del total de la venta.');

    await pulsar('Registrar venta por $45.000');
    backend.expectNone('ventas/mayoristas');
    expect(texto()).toContain(
      'La suma de los importes de las cuotas no coincide con el total de la venta.',
    );

    await pulsar('Agregar cuota');
    expect(texto()).toContain('2 cuotas pactadas');
    expect(texto()).not.toContain('Falta pactar');
    expect(campos('.linea-venta__fecha').map((c) => c.value)).toEqual([EN_30_DIAS, EN_60_DIAS]);
    // La primera cuota se cobra al registrar la venta: solo la segunda queda a crédito
    await cambiar('.linea-venta__fecha', HOY);
    await marcar('Cobrada al registrar la venta');
    expect(texto()).toMatch(/A crédito en esta venta\s*\$30\.000/);

    await pulsar('Registrar venta por $45.000');
    const solicitud = alta();
    expect(solicitud.request.body.cuotas).toEqual([
      { importe: 15000, fechaVencimiento: HOY, pagada: true },
      { importe: 30000, fechaVencimiento: EN_60_DIAS, pagada: false },
    ]);
    solicitud.flush({ datos: { id: 12, numero: 'V-00012' } });
    await esperar();
  });

  it('RNS-CUO-08: no registra la venta con una cuota sin importe', async () => {
    const { backend, texto, agregar, cambiar, pulsar } = await crear();
    await agregar();
    await cambiar('.linea-venta__cantidad', '10');

    await pulsar('Pactar cuotas');
    // Sin diferencia por pactar, la cuota agregada queda sin importe
    await pulsar('Agregar cuota');
    expect(texto()).toContain('2 cuotas pactadas');

    await pulsar('Registrar venta por $45.000');
    backend.expectNone('ventas/mayoristas');
    expect(texto()).toContain('El importe de cada cuota debe ser mayor que cero.');
  });

  it('RNS-CLI-03: superar el crédito disponible requiere una autorización expresa', async () => {
    const { backend, texto, agregar, cambiar, pulsar, marcar, alta } = await crear();
    await agregar();
    await cambiar('.linea-venta__cantidad', '20');

    expect(texto()).toMatch(/Excede el límite en\s*\$10\.000/);
    expect(texto()).toContain('La venta supera el crédito disponible del cliente.');

    await pulsar('Registrar venta por $90.000');
    backend.expectNone('ventas/mayoristas');
    expect(texto()).toContain('Su registro requiere una autorización expresa.');

    await marcar('Autorizar la venta por encima del límite de crédito');
    await pulsar('Registrar venta por $90.000');
    const solicitud = alta();
    expect(solicitud.request.body.autorizaExcesoCredito).toBe(true);
    solicitud.flush({ datos: { id: 12, numero: 'V-00012' } });
    await esperar();
  });

  it('informa el motivo si la API rechaza la venta y vuelve a consultar al cliente', async () => {
    const { texto, agregar, pulsar, alta, exito, responderCuenta } = await crear();
    await agregar();

    await pulsar('Registrar venta por $4.500');
    alta().flush(
      { status: 409, code: 'VENTA_STOCK_INSUFICIENTE', mensaje: 'Sin stock.' },
      { status: 409, statusText: 'Error' },
    );
    await esperar();
    await responderCuenta();

    expect(exito).not.toHaveBeenCalled();
    expect(texto()).toContain('La venta no se registró.');
    expect(TestBed.inject(Router).url).toBe('/ventas/mayoristas/5/venta');
  });

  it('RNS-CLI-05: un cliente suspendido por mora no registra ventas', async () => {
    const { texto, raiz } = await crear(cuenta({ suspendido: true }));

    expect(texto()).toContain('El cliente no registra nuevas ventas');
    expect(texto()).toContain('tiene cuotas vencidas sin pagar');
    expect(raiz.querySelector('input[role="combobox"]')).toBeNull();
  });
});
