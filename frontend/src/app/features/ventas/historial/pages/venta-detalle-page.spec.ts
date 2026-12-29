import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject, of } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { BreadcrumbService } from '@core/navigation/breadcrumbs';
import { DialogoService, ToastService } from '@shared/ui';
import { DatosFactura } from '../components/emitir-factura';
import {
  CompraTiendaDto,
  ComprobanteDto,
  MovimientoDeVentaDto,
  VentaDetalleDto,
} from '../data-access/models/ventas.dto';
import VentaDetallePage from './venta-detalle-page';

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

function venta(cambios: Partial<VentaDetalleDto> = {}): VentaDetalleDto {
  return {
    id: 412,
    numero: 'V-00412',
    fecha: '2026-11-14T14:42:00.000Z',
    estado: 'ENTREGADA',
    estadoFacturacion: 'SIN_FACTURAR',
    canal: 'MOSTRADOR',
    medioPago: 'EFECTIVO',
    totalNeto: 16200,
    unidades: 3,
    vendedor: 'lgomez',
    cliente: null,
    motivoRechazoFactura: null,
    totalBruto: 18000,
    totalDescuentos: 1800,
    totalImpuestos: 2811.57,
    totalEnvio: 0,
    preciosIncluyenIva: true,
    cobroEnProceso: false,
    cobro: null,
    cobrado: 16200,
    diferenciaDeCobro: 0,
    version: 0,
    edicion: { editable: false, motivo: 'PLAZO_VENCIDO', hasta: null },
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
        descuentoAplicado: 10,
        subtotal: 16200,
        alicuotaIva: 21,
        estado: 'VIGENTE',
        cantidadDevuelta: 0,
      },
    ],
    cuotas: [
      {
        id: 7,
        numeroCuota: 1,
        importe: 16200,
        importeCobrado: 16200,
        importeAcreditado: 0,
        saldo: 0,
        fechaVencimiento: '2026-11-14',
        fechaPago: '2026-11-14T14:42:00.000Z',
        vencida: false,
      },
    ],
    comprobantes: [
      {
        id: 8,
        tipo: 'TICKET',
        letra: 'NO_APLICA',
        numeroCompleto: '00001-00000031',
        denominacion: 'Ticket 00001-00000031',
        fechaEmision: '2026-11-14T14:42:00.000Z',
        importeTotal: 16200,
        tipoAutorizacion: null,
        codigoAutorizacion: null,
        motivoRechazoAutorizacion: null,
        comprobanteOriginalId: null,
        saldo: null,
        notaCredito: null,
      },
    ],
    ...cambios,
  };
}

/** Venta facturada, con su factura pendiente de autorización de ARCA salvo que se indique otra cosa. */
function facturada(
  cambios: Partial<VentaDetalleDto> = {},
  factura: Partial<VentaDetalleDto['comprobantes'][number]> = {},
): VentaDetalleDto {
  return venta({
    estadoFacturacion: 'FACTURADA',
    comprobantes: [
      {
        id: 9,
        tipo: 'FACTURA',
        letra: 'B',
        numeroCompleto: '00001-00000012',
        denominacion: 'Factura B 00001-00000012',
        fechaEmision: '2026-11-14T14:45:00.000Z',
        importeTotal: 16200,
        tipoAutorizacion: 'SIN_AUTORIZACION',
        codigoAutorizacion: null,
        motivoRechazoAutorizacion: null,
        comprobanteOriginalId: null,
        saldo: null,
        notaCredito: null,
        ...factura,
      },
    ],
    ...cambios,
  });
}

function movimiento(cambios: Partial<MovimientoDeVentaDto> = {}): MovimientoDeVentaDto {
  return {
    id: 90,
    fecha: '2026-11-14T14:42:00.000Z',
    tipo: 'VENTA_MOSTRADOR',
    cantidad: -3,
    motivo: null,
    usuario: 'lgomez',
    varianteId: 3,
    codigoSku: 'CRI-077-AMB-350',
    producto: 'Copa de vino',
    ventaId: 412,
    venta: 'V-00412',
    ...cambios,
  };
}

const TODOS: Permiso[] = [
  'ventas:leer',
  'ventas:registrar',
  'ventas:cancelar',
  'mayoristas:administrar',
];

async function crear(inicial: VentaDetalleDto | null = venta(), permisos: Permiso[] = TODOS) {
  const confirmar = vi.fn(() => of(true));
  /** El drawer de la factura: se guarda lo que recibe y se cierra desde el test. */
  const cierre = new Subject<ComprobanteDto | undefined>();
  const abrirDrawer = vi.fn((_componente: unknown, _opciones: { data: DatosFactura }) => ({
    closed: cierre.asObservable(),
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas', component: Vacio },
          { path: 'ventas/:id', component: VentaDetallePage, data: { breadcrumb: 'Venta' } },
          { path: 'ventas/mayoristas/:id', component: Vacio },
          { path: 'inventario/stock/movimientos', component: Vacio },
          { path: 'login', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      {
        provide: AuthStore,
        useValue: { puede: (p: Permiso) => permisos.includes(p), limpiar: () => undefined },
      },
      { provide: DialogoService, useValue: { confirmar, abrirDrawer } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/412');
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const responder = async (datos: VentaDetalleDto) => {
    backend.expectOne('ventas/412').flush({ datos });
    await esperar();
  };
  if (inicial) await responder(inicial);

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === nombre) as
      HTMLButtonElement | undefined;
  const pulsar = async (nombre: string) => {
    boton(nombre)!.click();
    await esperar();
  };
  const panel = (titulo: string) =>
    [...raiz.querySelectorAll('app-panel')].find(
      (p) => p.querySelector('h2')?.textContent?.trim() === titulo,
    ) as HTMLElement;
  /** Responde los movimientos de stock de la venta, que solo consulta quien tiene el permiso de stock. */
  const responderMovimientos = async (datos: MovimientoDeVentaDto[]) => {
    const solicitud = backend.expectOne((r) => r.url === 'stock/movimientos');
    solicitud.flush({ datos, total: datos.length, pagina: 1, tamanio: 100 });
    await esperar();
    return solicitud;
  };
  const tablaMovimientos = () =>
    raiz.querySelector('app-tabla[etiqueta="Movimientos de stock de la venta"]') as HTMLElement;
  const rechazo = (codigo: string, status = 409) =>
    [
      { status, code: codigo, mensaje: 'Rechazo.' },
      { status, statusText: 'Error' },
    ] as const;

  return {
    backend,
    raiz,
    responder,
    texto,
    boton,
    pulsar,
    panel,
    rechazo,
    responderMovimientos,
    tablaMovimientos,
    confirmar,
    abrirDrawer,
    cierre,
  };
}

describe('VentaDetallePage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('RNS-VENTA-07: explica por qué la venta no se edita a quien tiene el permiso', async () => {
    const cancelada = venta({ edicion: { editable: false, motivo: 'CANCELADA', hasta: null } });
    const { texto } = await crear(cancelada, [...TODOS, 'ventas:editar']);
    expect(texto()).toContain('La venta está cancelada y no admite modificaciones.');
    TestBed.resetTestingModule();
    expect((await crear(cancelada)).texto()).not.toContain('no admite modificaciones');
  });

  it('RNS-VENTA-07: ofrece editar solo la venta que lo admite, con su permiso', async () => {
    const editable = venta({ edicion: { editable: true, motivo: null, hasta: null } });
    const enlace = (raiz: HTMLElement) =>
      [...raiz.querySelectorAll('a')].find((a) => a.textContent?.trim() === 'Editar venta');

    const { raiz } = await crear(editable, [...TODOS, 'ventas:editar']);
    expect(enlace(raiz)?.getAttribute('href')).toBe('/ventas/412/editar');
    TestBed.resetTestingModule();
    expect(enlace((await crear(editable)).raiz)).toBeUndefined();
    TestBed.resetTestingModule();
    expect(enlace((await crear(venta(), [...TODOS, 'ventas:editar'])).raiz)).toBeUndefined();
  });

  it('muestra el historial de cambios y la diferencia de dinero de una venta editada', async () => {
    const { texto, raiz } = await crear(
      venta({
        totalNeto: 10800,
        diferenciaDeCobro: -5400,
        version: 1,
        ediciones: [
          {
            id: 1,
            fecha: '2026-11-14T15:10:00.000Z',
            usuario: 'rsosa',
            motivo: 'Se cobró una copa de más.',
            totalAnterior: 16200,
            totalNuevo: 10800,
            cambios: [
              { dato: 'Cantidad', detalle: 'Copa de vino', anterior: '3', nuevo: '2' },
              { dato: 'Producto quitado', detalle: 'Jarra', anterior: '1 unidad', nuevo: null },
            ],
          },
        ],
      }),
    );

    const historial = raiz.querySelector(
      'app-tabla[etiqueta="Historial de cambios de la venta"]',
    ) as HTMLElement;
    expect(historial.textContent).toContain('rsosa');
    expect(historial.textContent).toContain('Motivo: Se cobró una copa de más.');
    expect(historial.textContent).toContain('Cantidad');
    expect(historial.textContent).toContain('—');
    expect(historial.textContent).not.toContain('No informado');
    expect(texto()).toMatch(/A devolver\s*\$5\.400/);
  });

  it('muestra las líneas, los totales, el comprobante y el pago de la venta', async () => {
    const { texto, panel, raiz } = await crear();

    expect(raiz.querySelector('h1')?.textContent).toBe('Venta V-00412');
    expect(TestBed.inject(BreadcrumbService).items().at(-1)?.label).toBe('Venta V-00412');
    expect(texto()).toContain('Entregada');
    expect(texto()).toContain('Registrada en Mostrador el 14/11/2026 11:42 por lgomez.');
    expect(texto()).toContain('1 producto, 3 unidades');
    const linea = raiz.querySelector('tbody tr')!.textContent!.replace(/\s+/g, ' ');
    expect(linea).toContain('Copa de vino');
    expect(linea).toContain('CRI-077-AMB-350 · Ámbar · 350 ml');
    expect(linea).toContain('$6.000');
    expect(linea).toContain('10 %');
    expect(linea).toContain('$16.200');
    expect(texto()).toContain('Subtotal$18.000');
    expect(texto()).toContain('Descuentos-$1.800');
    expect(texto()).toContain('Precios con IVA incluido. IVA contenido: $2.811,57');
    expect(panel('Comprador').textContent).toContain('Consumidor final, sin datos');
    expect(panel('Comprobantes').textContent).toContain('Sin facturar');
    const enlace = panel('Comprobantes').querySelector('a')!;
    expect(enlace.textContent?.trim()).toBe('Ticket 00001-00000031');
    expect(enlace.getAttribute('href')).toBe('/api/comprobantes/8/archivo');
    expect(panel('Pago').textContent).toContain('Cobrado');
    expect(panel('Pago').textContent).toContain('Efectivo');
  });

  it('muestra los datos del comprador, el IVA discriminado y las cuotas pactadas', async () => {
    const { texto, panel } = await crear(
      venta({
        canal: 'VENTA_MANUAL_MAYORISTA',
        cliente: 'Ferretería Del Paraná SRL',
        clienteMayoristaId: 5,
        preciosIncluyenIva: false,
        totalImpuestos: 3402,
        receptor: {
          cuit: '30712345678',
          razonSocial: 'Ferretería Del Paraná SRL',
          condicionIva: 'RESPONSABLE_INSCRIPTO',
          tipoDocumento: null,
          numeroDocumento: null,
          domicilio: null,
        },
        cuotas: [
          {
            id: 7,
            numeroCuota: 1,
            importe: 8100,
            importeCobrado: 3000,
            importeAcreditado: 0,
            saldo: 5100,
            fechaVencimiento: '2026-11-20',
            fechaPago: null,
            vencida: true,
          },
          {
            id: 8,
            numeroCuota: 2,
            importe: 8100,
            importeCobrado: 0,
            importeAcreditado: 0,
            saldo: 8100,
            fechaVencimiento: '2026-12-20',
            fechaPago: null,
            vencida: false,
          },
        ],
      }),
    );

    const comprador = panel('Comprador');
    expect(comprador.textContent).toContain('Ferretería Del Paraná SRL');
    expect(comprador.textContent).toContain('30-71234567-8');
    expect(comprador.textContent).toContain('Responsable inscripto');
    expect(comprador.textContent).toContain('Mayorista');
    expect(comprador.querySelector('a')?.getAttribute('href')).toBe('/ventas/mayoristas/5');
    expect(texto()).toContain('IVA$3.402');
    expect(texto()).not.toContain('Precios con IVA incluido');
    const pago = panel('Pago').textContent!.replace(/\s+/g, ' ');
    expect(pago).toContain('Con cuotas vencidas');
    expect(pago).toContain('Vencimiento: 20/11/2026');
    // CUU7.5, camino 1.a: el cobro parcial de una cuota informa lo cobrado y su saldo
    expect(pago).toContain('Cobrado: $3.000. Saldo: $5.100');
    expect(pago).toContain('Vencida');
    expect(pago).toContain('Pendiente');
  });

  it('RNS-CMP-05: pide los datos del comprador al emitir la factura de una venta', async () => {
    const { backend, pulsar, responder, confirmar, abrirDrawer, cierre, panel } = await crear();

    await pulsar('Emitir factura');
    backend
      .expectOne('datos-fiscales')
      .flush({ datos: { montoIdentificacionConsumidorFinal: 10_000_000 } });
    await esperar();
    expect(confirmar).not.toHaveBeenCalled();
    const datos = abrirDrawer.mock.calls[0][1].data;
    expect(datos).toMatchObject({
      numero: 'V-00412',
      total: 16200,
      montoIdentificacion: 10_000_000,
      receptor: { cuit: null, razonSocial: null },
    });

    // El drawer emite la factura con los datos que se completaron
    const receptor = {
      cuit: '30712345671',
      razonSocial: 'Hotel Plaza SA',
      condicionIva: 'RESPONSABLE_INSCRIPTO' as const,
      tipoDocumento: null,
      numeroDocumento: null,
      domicilio: null,
    };
    datos.facturar(receptor).subscribe((factura) => cierre.next(factura));
    const solicitud = backend.expectOne('comprobantes/facturar');
    expect(solicitud.request.body).toEqual({ ventaId: 412, receptor });
    solicitud.flush({ datos: { id: 9 } });
    await esperar();
    await responder(venta({ estadoFacturacion: 'FACTURADA' }));

    expect(panel('Comprobantes').textContent).toContain('Facturada');
  });

  it('abre el drawer de la factura aunque no se conozca el importe de identificación', async () => {
    const { backend, pulsar, rechazo, abrirDrawer, cierre, boton } = await crear();

    await pulsar('Emitir factura');
    backend.expectOne('datos-fiscales').flush(...rechazo('ERROR_INTERNO', 500));
    await esperar();

    expect(abrirDrawer.mock.calls[0][1].data.montoIdentificacion).toBeNull();
    // Al cerrar el drawer sin emitir, la venta queda como estaba
    cierre.next(undefined);
    await esperar();
    expect(boton('Emitir factura')!.disabled).toBe(false);
  });

  it('factura la venta mayorista con los datos de su cliente, con confirmación previa', async () => {
    const mayorista = venta({ clienteMayoristaId: 5, cliente: 'Restaurante La Estancia SRL' });
    const { backend, pulsar, responder, confirmar, abrirDrawer, panel } = await crear(mayorista);

    await pulsar('Emitir factura');
    expect(abrirDrawer).not.toHaveBeenCalled();
    expect(confirmar).toHaveBeenCalledWith(
      expect.objectContaining({
        mensaje: expect.stringContaining('a nombre de Restaurante La Estancia SRL por $16.200'),
      }),
    );
    const solicitud = backend.expectOne('comprobantes/facturar');
    expect(solicitud.request.body).toEqual({ ventaId: 412 });
    solicitud.flush({ datos: { id: 9 } });
    await esperar();
    await responder(venta({ ...mayorista, estadoFacturacion: 'FACTURADA' }));

    expect(panel('Comprobantes').textContent).toContain('Facturada');
  });

  it('informa el rechazo de la factura de una venta mayorista sin modificarla', async () => {
    const { backend, pulsar, rechazo, texto, boton } = await crear(
      venta({ clienteMayoristaId: 5, cliente: 'Restaurante La Estancia SRL' }),
    );

    await pulsar('Emitir factura');
    backend.expectOne('comprobantes/facturar').flush(...rechazo('COMPROBANTE_RECEPTOR_INCOMPLETO'));
    await esperar();

    expect(texto()).toContain('La factura A requiere');
    expect(boton('Emitir factura')).toBeDefined();
  });

  it('decisión COMPROBANTE: avisa que la factura emitida queda pendiente de autorización de ARCA', async () => {
    const mayorista = venta({ clienteMayoristaId: 5, cliente: 'Restaurante La Estancia SRL' });
    const { backend, pulsar, responder, panel } = await crear(mayorista);
    const info = vi.spyOn(TestBed.inject(ToastService), 'info');

    await pulsar('Emitir factura');
    backend
      .expectOne('comprobantes/facturar')
      .flush({ datos: { id: 9, tipoAutorizacion: 'SIN_AUTORIZACION' } });
    await esperar();
    await responder(facturada({ clienteMayoristaId: 5, cliente: 'Restaurante La Estancia SRL' }));

    expect(info).toHaveBeenCalledWith('Factura emitida. Queda pendiente de autorización de ARCA.');
    expect(panel('Comprobantes').textContent).toContain('Pendiente de autorización');
  });

  it('decisión COMPROBANTE: solicita de nuevo la autorización de un comprobante pendiente', async () => {
    const { backend, pulsar, responder, panel } = await crear(facturada());
    const exito = vi.spyOn(TestBed.inject(ToastService), 'exito');

    await pulsar('Reintentar autorización');
    const solicitud = backend.expectOne('comprobantes/9/autorizar');
    expect(solicitud.request.method).toBe('POST');
    solicitud.flush({ datos: { id: 9, tipoAutorizacion: 'CAE' } });
    await esperar();
    await responder(
      facturada({}, { tipoAutorizacion: 'CAE', codigoAutorizacion: '90060100000012' }),
    );

    expect(exito).toHaveBeenCalledWith('Comprobante autorizado.');
    const comprobantes = panel('Comprobantes').textContent!.replace(/\s+/g, ' ');
    expect(comprobantes).toContain('Autorizado por ARCA');
    expect(comprobantes).toContain('CAE 90060100000012');
    expect(comprobantes).not.toContain('Reintentar autorización');
  });

  it('decisión COMPROBANTE: informa el motivo con el que ARCA rechazó la autorización', async () => {
    const { backend, pulsar, responder, panel, texto, boton } = await crear(facturada());

    await pulsar('Reintentar autorización');
    backend.expectOne('comprobantes/9/autorizar').flush(
      {
        status: 409,
        code: 'COMPROBANTE_AUTORIZACION_RECHAZADA',
        mensaje: 'ARCA rechazó la autorización del comprobante.',
        detalle: '10015: El campo DocNro es inválido',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await esperar();
    // La venta se consulta de nuevo: la API registró el motivo en el comprobante
    await responder(
      facturada({}, { motivoRechazoAutorizacion: '10015: El campo DocNro es inválido' }),
    );

    expect(texto()).toContain(
      'ARCA rechazó la autorización del comprobante. Motivo informado «10015: El campo DocNro es inválido».',
    );
    const comprobantes = panel('Comprobantes').textContent!.replace(/\s+/g, ' ');
    expect(comprobantes).toContain('Rechazado por ARCA');
    expect(comprobantes).toContain('10015: El campo DocNro es inválido');
    expect(boton('Reintentar autorización')!.disabled).toBe(false);
  });

  it('decisión COMPROBANTE: informa que ARCA no respondió y conserva el comprobante pendiente', async () => {
    const { backend, pulsar, responder, rechazo, texto, boton } = await crear(facturada());

    await pulsar('Reintentar autorización');
    backend
      .expectOne('comprobantes/9/autorizar')
      .flush(...rechazo('COMPROBANTE_ARCA_NO_DISPONIBLE', 503));
    await esperar();
    await responder(facturada());

    expect(texto()).toContain('ARCA no respondió la solicitud de autorización.');
    expect(boton('Reintentar autorización')).toBeDefined();
  });

  it('sin permiso para registrar ventas no ofrece reintentar la autorización', async () => {
    const { boton, panel } = await crear(facturada(), ['ventas:leer']);

    expect(panel('Comprobantes').textContent).toContain('Pendiente de autorización');
    expect(boton('Reintentar autorización')).toBeUndefined();
  });

  it('decisión COMPROBANTE: anula la factura pendiente y la venta vuelve a ofrecer su emisión', async () => {
    const { backend, pulsar, responder, confirmar, boton } = await crear(facturada());
    const exito = vi.spyOn(TestBed.inject(ToastService), 'exito');
    expect(boton('Emitir factura')).toBeUndefined();

    await pulsar('Anular');
    expect(confirmar).toHaveBeenCalledWith(
      expect.objectContaining({
        titulo: 'Anular comprobante',
        mensaje: expect.stringContaining('La venta quedará pendiente de facturación.'),
        peligro: true,
      }),
    );
    const solicitud = backend.expectOne('comprobantes/9');
    expect(solicitud.request.method).toBe('DELETE');
    solicitud.flush({ datos: { baja: 'fisica' } });
    await esperar();
    await responder(venta({ estadoFacturacion: 'PENDIENTE_FACTURACION' }));

    expect(exito).toHaveBeenCalledWith('Comprobante anulado.');
    expect(boton('Emitir factura')).toBeDefined();
  });

  it('decisión COMPROBANTE: informa que ARCA no respondió la consulta y no anula el comprobante', async () => {
    const { backend, pulsar, responder, rechazo, texto } = await crear(facturada());

    await pulsar('Anular');
    backend
      .expectOne('comprobantes/9')
      .flush(...rechazo('COMPROBANTE_CONSULTA_NO_DISPONIBLE', 503));
    await esperar();
    await responder(facturada());

    expect(texto()).toContain('ARCA no respondió la consulta del comprobante.');
  });

  it('sin el permiso de cancelar ventas no ofrece anular un comprobante pendiente', async () => {
    const { boton } = await crear(facturada(), ['ventas:leer', 'ventas:registrar']);

    expect(boton('Reintentar autorización')).toBeDefined();
    expect(boton('Anular')).toBeUndefined();
  });

  it('decisión COMPROBANTE: emite de nuevo la nota de crédito de una venta cancelada', async () => {
    const cancelada = facturada(
      { estado: 'CANCELADA' },
      { tipoAutorizacion: 'CAE', codigoAutorizacion: '90060100000012' },
    );
    const { backend, pulsar, responder, confirmar, boton } = await crear(cancelada);
    const exito = vi.spyOn(TestBed.inject(ToastService), 'exito');

    await pulsar('Emitir nota de crédito');
    expect(confirmar).toHaveBeenCalledWith(
      expect.objectContaining({ accion: 'Emitir nota de crédito' }),
    );
    const solicitud = backend.expectOne('comprobantes/nota-cancelacion');
    expect(solicitud.request.body).toEqual({ ventaId: 412 });
    solicitud.flush({ datos: { id: 15, tipo: 'NOTA_CREDITO', tipoAutorizacion: 'CAE' } });
    await esperar();
    await responder({
      ...cancelada,
      comprobantes: [
        ...cancelada.comprobantes,
        {
          ...cancelada.comprobantes[0],
          id: 15,
          tipo: 'NOTA_CREDITO',
          denominacion: 'Nota de crédito B 00001-00000004',
          comprobanteOriginalId: 9,
        },
      ],
    });

    expect(exito).toHaveBeenCalledWith('Nota de crédito emitida.');
    expect(boton('Emitir nota de crédito')).toBeUndefined();
  });

  it('decisión VENTA: informa el motivo del último rechazo de ARCA al emitir la factura', async () => {
    const { texto, boton } = await crear(
      venta({
        estadoFacturacion: 'PENDIENTE_FACTURACION',
        motivoRechazoFactura: '10015: El campo DocNro es inválido',
      }),
    );

    expect(texto()).toContain('ARCA rechazó la última solicitud de la factura.');
    expect(texto()).toContain('10015: El campo DocNro es inválido');
    expect(boton('Emitir factura')).toBeDefined();
  });

  it('RNS-VENTA-16: cancela una venta cobrada con el permiso de cancelación', async () => {
    const { backend, pulsar, texto, boton, confirmar } = await crear();

    await pulsar('Cancelar venta');
    expect(confirmar).toHaveBeenCalledWith(
      expect.objectContaining({ peligro: true, accion: 'Cancelar venta' }),
    );
    backend.expectOne('ventas/412/cancelar').flush({ datos: venta({ estado: 'CANCELADA' }) });
    await esperar();

    expect(texto()).toContain('Cancelada');
    expect(boton('Cancelar venta')).toBeUndefined();
    expect(boton('Emitir factura')).toBeUndefined();
  });

  it('RNS-VENTA-16: no ofrece cancelar una venta cobrada sin el permiso de cancelación', async () => {
    const { boton } = await crear(venta(), ['ventas:leer', 'ventas:registrar']);

    expect(boton('Cancelar venta')).toBeUndefined();
    expect(boton('Emitir factura')).toBeDefined();
  });

  it('RNS-DEV-11: la venta entregada ofrece solicitar una devolución a quien las registra', async () => {
    const { raiz } = await crear(venta(), [...TODOS, 'devoluciones:registrar']);
    const enlace = raiz.querySelector('a[href="/ventas/devoluciones/nueva?venta=412"]');
    expect(enlace?.textContent?.trim()).toBe('Solicitar devolución');
  });

  it('la venta con devoluciones enlaza a ellas y sin el permiso no ofrece solicitar otra', async () => {
    const { raiz, texto } = await crear(venta({ estado: 'DEVOLUCION_PARCIAL' }), [
      ...TODOS,
      'devoluciones:verificar',
    ]);
    expect(raiz.querySelector('a[href="/ventas/devoluciones?ventaId=412"]')).not.toBeNull();
    expect(texto()).not.toContain('Solicitar devolución');
  });

  it('no ofrece acciones a quien solo consulta el historial', async () => {
    const { boton } = await crear(venta({ estado: 'PENDIENTE', cuotas: [] }), ['ventas:leer']);

    expect(boton('Cancelar venta')).toBeUndefined();
    expect(boton('Emitir factura')).toBeUndefined();
    expect(boton('Cobrar')).toBeUndefined();
  });

  it('CUU1.2: confirma el cobro en proceso de una venta pendiente', async () => {
    const pendiente = venta({ estado: 'PENDIENTE', medioPago: 'DEBITO', cobroEnProceso: true });
    const { backend, pulsar, texto, boton } = await crear(pendiente);

    expect(texto()).toContain('El cobro está en proceso.');
    expect(boton('Cancelar venta')).toBeUndefined();
    await pulsar('Confirmar cobro');
    backend
      .expectOne('ventas/412/confirmar-cobro')
      .flush({ datos: venta({ medioPago: 'DEBITO' }) });
    await esperar();

    expect(texto()).not.toContain('El cobro está en proceso.');
    expect(texto()).toContain('Entregada');
    expect(boton('Confirmar cobro')).toBeUndefined();
  });

  it('CUU1.2: al abrir una venta con el cobro rechazado, lo informa y ofrece otro medio de pago', async () => {
    const rechazada = venta({ estado: 'PENDIENTE', medioPago: 'DEBITO', cobroEnProceso: false });
    const { texto, panel, raiz } = await crear(rechazada);

    expect(texto()).toContain('El cobro fue rechazado.');
    expect(texto()).toContain(
      'Seleccionar otro medio de pago en el panel Pago o cancelar la venta.',
    );
    expect(panel('Pago').textContent).toContain('Rechazado');
    expect(raiz.querySelector('#otro-medio')).not.toBeNull();
  });

  it('CUU1.2: sin permiso para registrar ventas, informa el cobro rechazado sin ofrecer el cobro', async () => {
    const rechazada = venta({ estado: 'PENDIENTE', medioPago: 'DEBITO', cobroEnProceso: false });
    const { texto, raiz } = await crear(rechazada, ['ventas:leer']);

    expect(texto()).toContain('El cobro fue rechazado.');
    expect(texto()).toContain('La venta continúa pendiente de cobro.');
    expect(raiz.querySelector('#otro-medio')).toBeNull();
  });

  it('CUU1.2: ante un cobro rechazado, cobra la venta con otro medio de pago', async () => {
    const pendiente = venta({ estado: 'PENDIENTE', medioPago: 'DEBITO', cobroEnProceso: true });
    const { backend, pulsar, texto, responder, rechazo, raiz } = await crear(pendiente);

    await pulsar('Confirmar cobro');
    backend.expectOne('ventas/412/confirmar-cobro').flush(...rechazo('VENTA_COBRO_RECHAZADO'));
    await esperar();
    await responder({ ...pendiente, cobroEnProceso: false });

    expect(texto()).toContain('El cobro fue rechazado.');
    const selector = raiz.querySelector('#otro-medio') as HTMLSelectElement;
    selector.value = 'TRANSFERENCIA';
    selector.dispatchEvent(new Event('change'));
    await esperar();
    await pulsar('Cobrar');
    const solicitud = backend.expectOne('ventas/412/cambiar-medio-de-pago');
    expect(solicitud.request.body).toEqual({ medioPago: 'TRANSFERENCIA' });
    solicitud.flush({ datos: venta({ medioPago: 'TRANSFERENCIA' }) });
    await esperar();

    expect(texto()).not.toContain('El cobro fue rechazado.');
    expect(texto()).toContain('Transferencia');
    expect(raiz.querySelector('#otro-medio')).toBeNull();
  });

  it('muestra la nota de crédito parcial, su reintegro y el plazo de arrepentimiento', async () => {
    const base = venta();
    const factura = {
      ...base.comprobantes[0],
      id: 8,
      tipo: 'FACTURA' as const,
      denominacion: 'Factura B 0001-00000008',
      importeTotal: 16200,
      tipoAutorizacion: 'CAE' as const,
      saldo: 10800,
    };
    const { texto, panel, raiz, backend } = await crear(
      venta({
        estado: 'DEVOLUCION_PARCIAL',
        estadoFacturacion: 'FACTURADA',
        canal: 'REDES_SOCIALES',
        reintegrado: 0,
        arrepentimiento: { dias: 10, hasta: '2026-11-24', vigente: true },
        lineas: [{ ...base.lineas[0], estado: 'DEVOLUCION_PARCIAL', cantidadDevuelta: 1 }],
        comprobantes: [
          factura,
          {
            ...factura,
            id: 10,
            tipo: 'NOTA_CREDITO',
            denominacion: 'Nota de crédito B 0001-00000001',
            importeTotal: 5400,
            saldo: null,
            comprobanteOriginalId: 8,
            notaCredito: {
              clase: 'DEVOLUCION',
              usuario: 'lgomez',
              motivo: 'CAMBIO_OPINION',
              detalle: null,
              formaReintegro: 'REINTEGRO_PROCESADOR',
              importeReintegro: 5400,
              fechaReintegro: null,
              reintegroPendiente: true,
            },
          },
        ],
      }),
      ['ventas:leer', 'ventas:cancelar'],
    );

    expect(texto()).toContain('1 de 3 devuelta');
    expect(texto()).toMatch(/Plazo de arrepentimiento\s*Hasta el 24\/11\/2026/);
    const comprobantes = panel('Comprobantes').textContent!.replace(/\s+/g, ' ');
    expect(comprobantes).toContain('-$5.400');
    expect(comprobantes).toContain('Sobre Factura B 0001-00000008. Cambio de opinión.');
    expect(comprobantes).toContain('Saldo sin acreditar: $10.800');
    expect(comprobantes).toContain('Reintegro pendiente: $5.400');
    expect(
      [...raiz.querySelectorAll('a')]
        .find((a) => a.textContent?.trim() === 'Emitir nota de crédito')
        ?.getAttribute('href'),
    ).toBe('/ventas/412/nota-de-credito');

    (
      raiz.querySelector(
        'button[aria-label="Registrar el reintegro de Nota de crédito B 0001-00000001"]',
      ) as HTMLButtonElement
    ).click();
    await esperar();
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((item) => item.textContent?.includes('Registrar la entrega en efectivo'))!
      .click();
    await esperar();
    const reintegro = backend.expectOne('comprobantes/10/reintegrar');
    expect(reintegro.request.body).toEqual({ formaReintegro: 'DINERO_EFECTIVO' });
    reintegro.flush({ datos: {} });
    await esperar();
    backend.expectOne('ventas/412').flush({ datos: venta() });
    await esperar();
  });

  it('RNS-MOV-08: muestra los movimientos de stock de la venta a quien consulta el stock', async () => {
    const { responderMovimientos, tablaMovimientos } = await crear(venta(), [
      'ventas:leer',
      'stock:leer',
    ]);
    const solicitud = await responderMovimientos([movimiento()]);

    const params = solicitud.request.params;
    expect(params.get('ventaId')).toBe('412');
    expect(params.get('orden')).toBe('fecha');
    expect(params.get('direccion')).toBe('desc');
    const contenido = tablaMovimientos().textContent!.replace(/\s+/g, ' ');
    expect(contenido).toContain('1 movimiento');
    expect(tablaMovimientos().querySelector('a')?.getAttribute('href')).toBe(
      '/inventario/stock/movimientos?ventaId=412',
    );
    const fila = tablaMovimientos().querySelector('tbody tr')!.textContent!.replace(/\s+/g, ' ');
    expect(fila).toContain('14/11/2026 11:42');
    expect(fila).toContain('Copa de vino');
    expect(fila).toContain('CRI-077-AMB-350');
    expect(fila).toContain('Venta en mostrador');
    expect(fila).toContain('−3');
    expect(fila).toContain('lgomez');
  });

  it('RNS-MOV-08: vuelve a consultar los movimientos al cancelarse la venta y muestra la reversión', async () => {
    const { backend, pulsar, responderMovimientos, tablaMovimientos } = await crear(venta(), [
      ...TODOS,
      'stock:leer',
    ]);
    await responderMovimientos([movimiento()]);

    await pulsar('Cancelar venta');
    backend.expectOne('ventas/412/cancelar').flush({ datos: venta({ estado: 'CANCELADA' }) });
    await esperar();
    await responderMovimientos([
      movimiento(),
      movimiento({ id: 91, tipo: 'REVERSION_VENTA', cantidad: 3, usuario: 'gerencia' }),
    ]);

    const filas = [...tablaMovimientos().querySelectorAll('tbody tr')].map((f) =>
      f.textContent!.replace(/\s+/g, ' '),
    );
    expect(filas).toHaveLength(2);
    expect(filas[1]).toContain('Reversión de venta');
    expect(filas[1]).toContain('+3');
    expect(tablaMovimientos().textContent).toContain('2 movimientos');
  });

  it('informa que la venta pendiente de cobro todavía no descontó stock', async () => {
    const { responderMovimientos, tablaMovimientos } = await crear(
      venta({ estado: 'PENDIENTE', medioPago: 'DEBITO', cobroEnProceso: true }),
      ['ventas:leer', 'stock:leer'],
    );
    await responderMovimientos([]);

    expect(tablaMovimientos().textContent).toContain('Sin movimientos de stock');
    expect(tablaMovimientos().textContent).toContain(
      'El stock de los productos se descuenta al confirmarse el cobro de la venta.',
    );
  });

  it('informa el error al cargar los movimientos, sin afectar el resto de la venta, y permite reintentar', async () => {
    const { backend, raiz, rechazo, responderMovimientos, tablaMovimientos, panel } = await crear(
      venta(),
      ['ventas:leer', 'stock:leer'],
    );
    backend.expectOne((r) => r.url === 'stock/movimientos').flush(...rechazo('ERROR_INTERNO', 500));
    await esperar();

    expect(tablaMovimientos().textContent).toContain('No fue posible cargar los movimientos');
    expect(panel('Pago').textContent).toContain('Cobrado');
    const reintentar = [...raiz.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Reintentar',
    )!;
    reintentar.click();
    await esperar();
    await responderMovimientos([movimiento()]);
    expect(tablaMovimientos().querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('no consulta ni muestra los movimientos de stock sin el permiso de consultar el stock', async () => {
    const { tablaMovimientos } = await crear();

    expect(tablaMovimientos()).toBeNull();
  });

  it('CUU12.1: muestra el destinatario y la dirección de una venta con envío', async () => {
    const { panel } = await crear(
      venta({
        estado: 'COMPLETADA',
        canal: 'REDES_SOCIALES',
        totalEnvio: 1500,
        entrega: {
          nombreDestinatario: 'Lucía Fernández',
          telefonoContacto: '341 555-0101',
          emailDestinatario: null,
          tipoDocumento: null,
          numeroDocumento: null,
          direccion: {
            calle: 'San Martín',
            numero: '1450',
            piso: '3',
            departamento: 'B',
            codigoPostal: '2000',
            localidad: 'Rosario',
            provincia: 'SANTA_FE',
          },
        },
      }),
    );

    const entrega = panel('Entrega').textContent ?? '';
    expect(entrega).toContain('Lucía Fernández');
    expect(entrega).toContain('341 555-0101');
    expect(entrega).toContain('San Martín 1450, piso 3, departamento B');
    expect(entrega).toContain('2000 Rosario, Santa Fe');
    expect(entrega).toContain('$1.500');
  });

  it('RNS-ENV-01: enlaza el pedido de la venta con envío a quien gestiona los pedidos', async () => {
    const { panel, backend } = await crear(
      venta({
        estado: 'COMPLETADA',
        canal: 'REDES_SOCIALES',
        totalEnvio: 1500,
        entrega: {
          nombreDestinatario: 'Lucía Fernández',
          telefonoContacto: null,
          emailDestinatario: null,
          tipoDocumento: null,
          numeroDocumento: null,
          direccion: {
            calle: 'San Martín',
            numero: '1450',
            piso: null,
            departamento: null,
            codigoPostal: '2000',
            localidad: 'Rosario',
            provincia: 'SANTA_FE',
          },
        },
      }),
      [...TODOS, 'pedidos:gestionar'],
    );
    const solicitud = backend.expectOne((r) => r.url === 'pedidos');
    expect(solicitud.request.params.get('ventaId')).toBe('412');
    solicitud.flush({
      datos: [{ id: 7, estado: 'PREPARADO' }],
      total: 1,
      pagina: 1,
      tamanio: 1,
    });
    await esperar();

    const entrega = panel('Entrega');
    expect(entrega.querySelector('a[href="/ventas/pedidos/7"]')?.textContent?.trim()).toBe(
      'Ver pedido',
    );
    expect(entrega.textContent).toContain('Preparado');
  });

  it('una venta sin envío no muestra el panel de entrega', async () => {
    const { panel } = await crear();

    expect(panel('Entrega')).toBeUndefined();
  });

  it('informa que la venta no existe', async () => {
    const { backend, texto, rechazo } = await crear(null);
    backend.expectOne('ventas/412').flush(...rechazo('NO_ENCONTRADO', 404));
    await esperar();

    expect(texto()).toContain('La venta no existe');
  });

  describe('venta de la tienda online', () => {
    const COMPRA: CompraTiendaDto = {
      id: 7,
      idExterno: '900001',
      numero: '1050',
      fechaCompra: '2026-12-06T14:05:00.000Z',
      comprador: 'Luciana Ferreyra',
      documento: '30123456',
      entrega: 'ENVIO',
      medioPago: 'CREDITO',
      medioInformado: 'Mercado Pago · tarjeta de crédito',
      total: 110380,
      diferencia: 0,
      venta: { id: 412, numero: 'V-00412', estado: 'COMPLETADA' },
      estado: 'PAGADA',
      motivo: null,
      fechaPago: '2026-12-06T14:05:00.000Z',
      fechaCancelacion: null,
      descartadaPor: null,
      fechaImportacion: '2026-12-06T14:07:00.000Z',
      fechaCambioEnTienda: null,
      url: 'https://bazar.mitiendanube.com/admin/orders/900001',
      seguimiento: null,
    };
    const deLaTienda = (cambios: Partial<VentaDetalleDto> = {}) =>
      venta({ canal: 'ECOMMERCE_PROPIO', vendedor: null, ...cambios });

    it('decisión COMPRA_TIENDANUBE: muestra la compra de Tiendanube y no ofrece cancelar la venta', async () => {
      const f = await crear(deLaTienda());
      f.backend.expectOne('tiendanube/compras/venta/412').flush({ datos: COMPRA });
      await esperar();
      expect(f.texto()).toContain(
        'con la compra n.º 1050 de Tiendanube. La cancelación se realiza desde Tiendanube.',
      );
      const tienda = f.panel('Tienda online').textContent?.replace(/\s+/g, ' ');
      expect(tienda).toContain('N.º 1050');
      expect(tienda).toContain('Mercado Pago · tarjeta de crédito');
      expect(tienda).toContain('Pagada');
      expect(f.panel('Pago').textContent).toContain('Tiendanube');
      expect(f.boton('Cancelar venta')).toBeUndefined();
      expect(f.boton('Emitir factura')).toBeDefined();
    });

    it('la venta pendiente de pago en la tienda no informa un cobro rechazado ni ofrece cobrarla', async () => {
      const f = await crear(deLaTienda({ estado: 'PENDIENTE', cobroEnProceso: false }));
      f.backend
        .expectOne('tiendanube/compras/venta/412')
        .flush({ datos: { ...COMPRA, estado: 'PENDIENTE_PAGO', fechaPago: null } });
      await esperar();
      expect(f.texto()).not.toContain('El cobro fue rechazado.');
      expect(f.boton('Cobrar')).toBeUndefined();
      expect(f.boton('Cancelar venta')).toBeUndefined();
      expect(f.panel('Tienda online').textContent).toContain('Pendiente');
    });

    it('las demás ventas no consultan la compra de la tienda', async () => {
      const f = await crear();
      f.backend.expectNone('tiendanube/compras/venta/412');
      expect(f.panel('Tienda online')).toBeUndefined();
    });
  });

  describe('retiro en el local de una compra de la tienda online', () => {
    type Seguimiento = NonNullable<CompraTiendaDto['seguimiento']>;
    const seguimiento = (cambios: Partial<Seguimiento> = {}): Seguimiento => ({
      entrega: 'POR_PREPARAR',
      pedidoId: null,
      operadorLogistico: null,
      codigoSeguimiento: null,
      fechaDespacho: null,
      fechaListaParaRetirar: null,
      listaParaRetirarPor: null,
      fechaRetiro: null,
      retiroRegistradoPor: null,
      avisos: 'SIN_AVISOS',
      estadoEnTienda: null,
      codigoInformado: null,
      ultimoAviso: null,
      pendiente: null,
      motivo: null,
      ...cambios,
    });
    const compra = (s: Seguimiento): CompraTiendaDto =>
      ({
        id: 7,
        numero: '1051',
        comprador: 'Carlos Ibáñez',
        entrega: 'RETIRO',
        estado: 'PAGADA',
        medioPago: 'TRANSFERENCIA',
        medioInformado: 'Transferencia',
        fechaPago: '2026-12-29T15:15:00.000Z',
        fechaImportacion: '2026-12-29T15:16:00.000Z',
        url: null,
        seguimiento: s,
      }) as CompraTiendaDto;
    const deLaTienda = () =>
      venta({ canal: 'ECOMMERCE_PROPIO', vendedor: null, estado: 'COMPLETADA', entrega: null });

    it('decisión ENVIO_TIENDANUBE: marca la compra lista para retirar y Tiendanube avisa al comprador', async () => {
      const f = await crear(deLaTienda());
      f.backend.expectOne('tiendanube/compras/venta/412').flush({ datos: compra(seguimiento()) });
      await esperar();
      expect(f.texto()).toContain('para retirar en el local.');
      expect(f.texto()).toContain('Retiro pendiente.');
      const entrega = f.panel('Entrega').textContent?.replace(/\s+/g, ' ');
      expect(entrega).toContain('Retiro en el local');
      expect(entrega).toContain('Por preparar');
      expect(entrega).toContain('Carlos Ibáñez');
      expect(f.boton('Registrar retiro')).toBeUndefined();
      expect(f.boton('Emitir factura')!.className).toContain('secundario');

      await f.pulsar('Marcar lista para retirar');
      expect(f.confirmar).toHaveBeenCalled();
      const marca = f.backend.expectOne('tiendanube/compras/7/lista-para-retirar');
      expect(marca.request.method).toBe('POST');
      const lista = seguimiento({
        entrega: 'LISTA_PARA_RETIRAR',
        fechaListaParaRetirar: '2026-12-29T19:10:00.000Z',
        listaParaRetirarPor: 'vsosa',
        avisos: 'INFORMADO',
        estadoEnTienda: 'READY_FOR_PICKUP',
        ultimoAviso: '2026-12-29T19:10:30.000Z',
      });
      marca.flush({ datos: compra(lista) });
      await esperar();
      await f.responder(deLaTienda());
      f.backend.expectOne('tiendanube/compras/venta/412').flush({ datos: compra(lista) });
      await esperar();
      expect(f.texto()).toContain('Lista para retirar en el local desde el');
      expect(f.panel('Tienda online').textContent).toContain('Lista para retirar');
      expect(f.panel('Entrega').textContent).toContain('por vsosa');
      expect(f.boton('Registrar retiro')).toBeDefined();
      expect(f.boton('Marcar lista para retirar')).toBeUndefined();
    });

    it('decisión ENVIO_TIENDANUBE: registra el retiro y la venta pasa a Entregada', async () => {
      const f = await crear(deLaTienda());
      const lista = seguimiento({
        entrega: 'LISTA_PARA_RETIRAR',
        fechaListaParaRetirar: '2026-12-29T19:10:00.000Z',
      });
      f.backend.expectOne('tiendanube/compras/venta/412').flush({ datos: compra(lista) });
      await esperar();
      await f.pulsar('Registrar retiro');
      const mensaje = (f.confirmar.mock.calls[0] as unknown as [{ mensaje: string }])[0].mensaje;
      expect(mensaje).toContain('retirada por Carlos Ibáñez');
      const retiro = seguimiento({
        entrega: 'RETIRADO',
        fechaListaParaRetirar: '2026-12-29T19:10:00.000Z',
        fechaRetiro: '2026-12-29T20:00:00.000Z',
        retiroRegistradoPor: 'prueba',
      });
      f.backend.expectOne('tiendanube/compras/7/retiro').flush({ datos: compra(retiro) });
      await esperar();
      await f.responder({ ...deLaTienda(), estado: 'ENTREGADA' });
      f.backend.expectOne('tiendanube/compras/venta/412').flush({ datos: compra(retiro) });
      await esperar();
      expect(f.texto()).toContain('Retirada en el local el');
      expect(f.panel('Entrega').textContent).toContain('Retirado');
      expect(f.boton('Registrar retiro')).toBeUndefined();
    });

    it('sin el permiso de gestionar los pedidos ni de registrar ventas, no ofrece las acciones del retiro', async () => {
      const f = await crear(deLaTienda(), ['ventas:leer']);
      f.backend.expectOne('tiendanube/compras/venta/412').flush({ datos: compra(seguimiento()) });
      await esperar();
      expect(f.boton('Marcar lista para retirar')).toBeUndefined();
      expect(f.texto()).not.toContain('Retiro pendiente.');
      expect(f.panel('Entrega').textContent).toContain('Por preparar');
    });
  });
});
