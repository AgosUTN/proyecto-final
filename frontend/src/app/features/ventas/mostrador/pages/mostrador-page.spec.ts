import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DatosFiscalesDto, VarianteDto, VentaDto } from '../data-access/models/mostrador.dto';
import { TicketStore } from '../data-access/ticket.store';
import MostradorPage from './mostrador-page';

@Component({ template: '' })
class Vacio {}

/** Deja correr la navegación y los efectos sin esperar las solicitudes pendientes. */
const esperar = (ms = 0) => new Promise((r) => setTimeout(r, ms));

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
    disponible: 4,
    reservada: 0,
    pendientePago: 0,
    pendiente: 0,
    totalProducto: 4,
    stockMinimoProducto: 0,
    nivel: null,
    ultimaActualizacion: '2026-11-28T19:42:00.000Z',
    precioVigente: 4500,
    ...cambios,
  };
}

function fiscales(cambios: Partial<DatosFiscalesDto> = {}): DatosFiscalesDto {
  return {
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
    ...cambios,
  };
}

function venta(cambios: Partial<VentaDto> = {}): VentaDto {
  return {
    id: 12,
    numero: 'V-00012',
    estado: 'ENTREGADA',
    totalNeto: 9000,
    cobroEnProceso: false,
    cobrado: 9000,
    diferenciaDeCobro: 0,
    version: 0,
    edicion: { editable: false, motivo: 'PLAZO_VENCIDO', hasta: null },
    ediciones: [],
    comprobantes: [{ id: 8, tipo: 'TICKET' }],
    ...cambios,
  } as VentaDto;
}

/** Venta registrada con débito, con su cobro en proceso. */
function ventaEnCobro(): VentaDto {
  return venta({
    estado: 'PENDIENTE',
    totalNeto: 4500,
    cobroEnProceso: true,
    cobro: {
      qr: 'data:image/png;base64,AAAA',
      vencimiento: new Date(Date.now() + 600_000).toISOString(),
    },
    comprobantes: [],
  });
}

const panelDeCobro = () => document.querySelector<HTMLElement>('app-cobro-qr');

/** Pulsa una acción del panel de cobro. */
async function pulsarEnPanel(nombre: string) {
  const acciones = [...panelDeCobro()!.querySelectorAll('button')];
  acciones.find((b) => b.textContent?.includes(nombre) || b.ariaLabel === nombre)!.click();
  await esperar();
}

async function crear(
  opciones: { telefono?: boolean; fiscales?: DatosFiscalesDto; pendiente?: VentaDto } = {},
) {
  const pantalla = new BehaviorSubject<BreakpointState>({
    matches: opciones.telefono ?? false,
    breakpoints: {},
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ventas/mostrador', component: MostradorPage },
        { path: 'ventas/:id', component: Vacio },
        { path: 'login', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: () => true, limpiar: () => undefined } },
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
    ],
  });
  const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
  const backend = TestBed.inject(HttpTestingController);
  const store = TestBed.inject(TicketStore);
  if (opciones.pendiente) store.fijarPendiente(opciones.pendiente);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/mostrador');
  await esperar();
  backend.expectOne('datos-fiscales').flush({ datos: opciones.fiscales ?? fiscales() });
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

  /** Promoción con la que responde la API a las consultas de las líneas; sin indicarla, ninguna. */
  let promocion: { nombre: string; porcentaje: number; desde: number } | null = null;
  const fijarPromocion = (nueva: typeof promocion) => (promocion = nueva);
  /** Responde las consultas pendientes de la promoción vigente de cada línea. */
  const responderPromociones = async () => {
    for (const consulta of backend.match((r) => r.url === 'ventas/descuento-vigente')) {
      const cantidad = Number(consulta.request.params.get('cantidad'));
      consulta.flush({
        datos: {
          varianteId: Number(consulta.request.params.get('varianteId')),
          cantidad,
          descuento:
            promocion && cantidad >= promocion.desde
              ? { nombre: promocion.nombre, porcentaje: promocion.porcentaje }
              : null,
        },
      });
    }
    await esperar();
  };

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.includes(nombre)) as
      HTMLButtonElement | undefined;
  const pulsar = async (nombre: string) => {
    boton(nombre)!.click();
    await esperar();
  };
  const cambiar = async (selector: string, valor: string, evento = 'change') => {
    const campo = raiz.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    campo.value = valor;
    campo.dispatchEvent(new Event(evento, { bubbles: true }));
    await esperar();
    await responderPromociones();
  };
  const tecla = async (key: string) => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await esperar();
  };
  const agregar = async (...variantes: VarianteDto[]) => {
    for (const v of variantes) store.agregar(v);
    await esperar();
  };

  return {
    backend,
    harness,
    store,
    raiz,
    abrir,
    texto,
    boton,
    pulsar,
    cambiar,
    tecla,
    agregar,
    fijarPromocion,
    responderPromociones,
  };
}

describe('MostradorPage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.restoreAllMocks();
  });

  it('busca variantes activas y agrega la elegida al ticket', async () => {
    const { backend, raiz, texto, store } = await crear();
    expect(texto()).toContain('El ticket no tiene productos');

    const buscador = raiz.querySelector('input[role="combobox"]') as HTMLInputElement;
    buscador.focus();
    buscador.value = 'copa';
    buscador.dispatchEvent(new Event('input', { bubbles: true }));
    await esperar(350);
    // El selector pide una sola vez el total de variantes, para «Abrir la lista completa»
    backend
      .match((r) => r.url === 'stock' && r.params.get('tamanio') === '1')
      .forEach((r) => r.flush({ datos: [], total: 1, pagina: 1, tamanio: 1 }));
    const consulta = backend.expectOne((r) => r.url === 'stock' && r.params.get('tamanio') !== '1');
    expect(consulta.request.params.get('q')).toBe('copa');
    expect(consulta.request.params.get('activo')).toBe('true');
    consulta.flush({ datos: [variante()], total: 1, pagina: 1, tamanio: 12 });
    await esperar();

    const opcion = document.querySelector('[role="option"]') as HTMLElement;
    // La coincidencia va resaltada en su propio elemento: se compara el texto sin los espacios del marcado
    const sugerencia = opcion.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(sugerencia).toContain('Copa de vino · Ámbar · 350 ml');
    expect(sugerencia).toContain('$4.500 · 4 disponibles');
    opcion.click();
    await esperar();
    // Al agregar la línea consulta su promoción vigente, con el precio de lista
    const promocion = backend.expectOne((r) => r.url === 'ventas/descuento-vigente');
    expect(promocion.request.params.get('varianteId')).toBe('3');
    expect(promocion.request.params.get('cantidad')).toBe('1');
    expect(promocion.request.params.has('precioUnitario')).toBe(false);
    promocion.flush({ datos: { varianteId: 3, cantidad: 1, descuento: null } });
    await esperar();

    expect(store.lineas()).toHaveLength(1);
    expect(texto()).toContain('Ticket en curso con 1 producto y 1 unidad.');
    expect(buscador.value).toBe('');
  });

  it('CUU1.2: registra la venta en efectivo, abre el ticket y deja el ticket vacío', async () => {
    const { backend, texto, pulsar, agregar, abrir, store } = await crear();
    await agregar(variante(), variante());
    expect(texto()).toContain('Ticket en curso con 1 producto y 2 unidades.');
    expect(texto()).toContain('Precios con IVA incluido. IVA contenido: $1.561,98');

    await pulsar('Cobrar $9.000');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body).toEqual({
      canal: 'MOSTRADOR',
      medioPago: 'EFECTIVO',
      lineas: [{ varianteId: 3, cantidad: 2, precioUnitario: null, descuentoAplicado: null }],
      totalEnvio: 0,
      receptor: null,
    });
    alta.flush({ datos: venta() });
    await esperar();

    expect(texto()).toContain('Venta V-00012 registrada por $9.000.');
    expect(abrir).toHaveBeenCalledWith(
      '/api/comprobantes/8/archivo?formato=TIRA',
      '_blank',
      'noopener',
    );
    expect(store.lineas()).toEqual([]);
  });

  it('RNS-ROL-01: envía el precio puntual y el descuento de la línea', async () => {
    const { backend, raiz, texto, pulsar, cambiar, agregar } = await crear();
    await agregar(variante());
    await cambiar('.linea-venta__precio', '4000');
    // El precio editable se muestra con separador de miles
    expect((document.querySelector('.linea-venta__precio') as HTMLInputElement).value).toBe(
      '4.000',
    );
    await cambiar('.linea-venta__descuento', '10');
    await cambiar('.linea-venta__cantidad', '3');
    expect(texto()).toContain('Cobrar $10.800');
    expect(texto()).toContain('Descuentos');

    // Un valor que no es válido deja el anterior
    await cambiar('.linea-venta__cantidad', '0');
    expect((raiz.querySelector('.linea-venta__cantidad') as HTMLInputElement).value).toBe('3');

    await pulsar('Cobrar $10.800');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body.lineas).toEqual([
      { varianteId: 3, cantidad: 3, precioUnitario: 4000, descuentoAplicado: 10 },
    ]);
    alta.flush({ datos: venta({ totalNeto: 10800 }) });
  });

  it('propone la promoción vigente de la línea y deja que la aplique la API', async () => {
    const { backend, texto, pulsar, cambiar, agregar, fijarPromocion, raiz } = await crear();
    fijarPromocion({ nombre: 'Semana de la cristalería', porcentaje: 15, desde: 2 });
    await agregar(variante());
    await cambiar('.linea-venta__cantidad', '2');

    expect(texto()).toContain('Promoción «Semana de la cristalería» de 15 %');
    expect((raiz.querySelector('.linea-venta__descuento') as HTMLInputElement).value).toBe('15');
    expect(texto()).toContain('Cobrar $7.650');

    // Con una unidad, la línea deja de alcanzar la promoción
    await cambiar('.linea-venta__cantidad', '1');
    expect(texto()).not.toContain('Promoción');
    expect(texto()).toContain('Cobrar $4.500');

    await cambiar('.linea-venta__cantidad', '2');
    await pulsar('Cobrar $7.650');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body.lineas).toEqual([
      { varianteId: 3, cantidad: 2, precioUnitario: null, descuentoAplicado: null },
    ]);
    alta.flush({ datos: venta({ totalNeto: 7650 }) });
  });

  it('el descuento indicado reemplaza a la promoción y, al borrarlo, la promoción vuelve a regir', async () => {
    const { backend, texto, pulsar, cambiar, agregar, fijarPromocion, raiz } = await crear();
    fijarPromocion({ nombre: 'Semana de la cristalería', porcentaje: 15, desde: 1 });
    await agregar(variante());
    await cambiar('.linea-venta__cantidad', '2');
    await cambiar('.linea-venta__descuento', '5');

    expect(texto()).toContain(
      'Promoción «Semana de la cristalería» de 15 % reemplazada por el descuento indicado',
    );
    expect(texto()).toContain('Cobrar $8.550');

    await cambiar('.linea-venta__descuento', '');
    expect((raiz.querySelector('.linea-venta__descuento') as HTMLInputElement).value).toBe('15');
    expect(texto()).toContain('Cobrar $7.650');

    await cambiar('.linea-venta__descuento', '0');
    await pulsar('Cobrar $9.000');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body.lineas[0].descuentoAplicado).toBe(0);
    alta.flush({ datos: venta() });
  });

  it('CUU1.2, camino 2.a: ante el cobro rechazado, cobra la venta pendiente con otro medio', async () => {
    const { backend, texto, pulsar, agregar, store, boton } = await crear();
    await agregar(variante());
    await pulsar('Débito');
    await pulsar('Cobrar $4.500');
    backend.expectOne('ventas').flush({ datos: ventaEnCobro() });
    await esperar();
    expect(panelDeCobro()?.querySelector('img')?.getAttribute('src')).toBe(
      'data:image/png;base64,AAAA',
    );
    await pulsarEnPanel('Confirmar cobro');
    backend
      .expectOne('ventas/12/confirmar-cobro')
      .flush(
        { status: 409, code: 'VENTA_COBRO_RECHAZADO', mensaje: 'Rechazado.' },
        { status: 409, statusText: 'Conflict' },
      );
    await esperar();

    expect(panelDeCobro()).toBeNull();
    expect(texto()).toContain('El cobro fue rechazado.');
    expect(texto()).toContain('Venta V-00012 pendiente de cobro');
    expect(boton('Vaciar ticket')).toBeUndefined();
    expect(store.pendiente()?.cobroEnProceso).toBe(false);
    expect(texto()).toContain(
      'La venta V-00012 quedó registrada y su cobro con tarjeta de débito fue rechazado.',
    );
    // Propone otro medio de pago en lugar del rechazado
    expect(boton('Efectivo')?.getAttribute('aria-pressed')).toBe('true');
    // El ticket de la venta registrada no admite más productos
    expect((document.querySelector('input[role="combobox"]') as HTMLInputElement).disabled).toBe(
      true,
    );

    await pulsar('Efectivo');
    await pulsar('Cobrar con otro medio');
    const cambio = backend.expectOne('ventas/12/cambiar-medio-de-pago');
    expect(cambio.request.body).toEqual({ medioPago: 'EFECTIVO' });
    cambio.flush({ datos: venta({ totalNeto: 4500 }) });
    await esperar();

    expect(texto()).toContain('Venta V-00012 registrada por $4.500.');
    expect(store.pendiente()).toBeNull();
    expect((document.querySelector('input[role="combobox"]') as HTMLInputElement).disabled).toBe(
      false,
    );
  });

  it('CUU1.2: completa la venta cuando el panel informa el cobro aprobado', async () => {
    const { backend, texto, pulsar, agregar, store, abrir } = await crear();
    await agregar(variante());
    await pulsar('Débito');
    await pulsar('Cobrar $4.500');
    backend.expectOne('ventas').flush({ datos: ventaEnCobro() });
    await esperar();
    await pulsarEnPanel('Confirmar cobro');
    backend.expectOne('ventas/12/confirmar-cobro').flush({ datos: venta({ totalNeto: 4500 }) });
    await esperar();

    expect(panelDeCobro()).toBeNull();
    expect(texto()).toContain('Venta V-00012 registrada por $4.500.');
    expect(abrir).toHaveBeenCalledWith(
      '/api/comprobantes/8/archivo?formato=TIRA',
      '_blank',
      'noopener',
    );
    expect(store.pendiente()).toBeNull();
  });

  it('D04: al cancelar el cobro, la venta sigue pendiente y admite otro medio de pago', async () => {
    const { backend, texto, pulsar, agregar, store, boton } = await crear();
    await agregar(variante());
    await pulsar('Débito');
    await pulsar('Cobrar $4.500');
    backend.expectOne('ventas').flush({ datos: ventaEnCobro() });
    await esperar();
    await pulsarEnPanel('Cancelar cobro');
    backend.expectOne('ventas/12/cancelar-cobro').flush({
      datos: venta({ estado: 'PENDIENTE', totalNeto: 4500, cobro: null, comprobantes: [] }),
    });
    await esperar();

    expect(panelDeCobro()).toBeNull();
    expect(store.pendiente()?.cobroEnProceso).toBe(false);
    expect(texto()).toContain('La venta V-00012 quedó registrada y todavía no fue cobrada.');
    expect(texto()).not.toContain('El cobro fue rechazado.');
    expect(boton('Cobrar con otro medio')).toBeDefined();
    expect(boton('Cancelar venta')).toBeDefined();
  });

  it('D04: al volver a la pantalla con un cobro en proceso, abre el panel con su código', async () => {
    const { backend, texto, pulsar, harness } = await crear({ pendiente: ventaEnCobro() });
    expect(panelDeCobro()?.querySelector('img')?.getAttribute('src')).toBe(
      'data:image/png;base64,AAAA',
    );
    backend.expectOne('ventas/12/confirmar-cobro').flush({ datos: ventaEnCobro() });
    await esperar();

    // Cerrado sin resultado, el cobro sigue en proceso y es posible continuarlo
    await pulsarEnPanel('Cerrar');
    expect(panelDeCobro()).toBeNull();
    expect(texto()).toContain('El cobro está en proceso.');
    await pulsar('Continuar cobro');
    backend.expectOne('ventas/12/confirmar-cobro').flush({ datos: ventaEnCobro() });
    await esperar();
    expect(panelDeCobro()).not.toBeNull();

    // Al salir de la pantalla, el panel se cierra
    await harness.navigateByUrl('/ventas/12');
    await esperar();
    expect(panelDeCobro()).toBeNull();
  });

  it('cancela la venta pendiente de cobro y conserva los productos del ticket', async () => {
    const { backend, texto, pulsar, agregar, store } = await crear();
    await agregar(variante());
    store.fijarPendiente(venta({ estado: 'PENDIENTE', totalNeto: 4500 }));
    await esperar();

    await pulsar('Cancelar venta');
    const confirmar = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Cancelar venta' && b.closest('[role="alertdialog"]'),
    ) as HTMLButtonElement;
    confirmar.click();
    await esperar();
    backend.expectOne('ventas/12/cancelar').flush({ datos: venta({ estado: 'CANCELADA' }) });
    await esperar();

    expect(store.pendiente()).toBeNull();
    expect(store.lineas()).toHaveLength(1);
    expect(texto()).toContain('Cobrar $4.500');
  });

  it('RNS-CMP-05: la factura a un responsable inscripto exige CUIT y razón social, y se emite al cobrar', async () => {
    const { backend, texto, pulsar, cambiar, agregar, abrir } = await crear();
    await agregar(variante());
    await pulsar('Factura');
    await cambiar('select[formcontrolname="condicionIva"]', 'RESPONSABLE_INSCRIPTO');

    await pulsar('Cobrar $4.500');
    expect(texto()).toContain('Campo obligatorio.');
    backend.expectNone('ventas');

    // El campo queda asociado con su etiqueta
    const numero = document.querySelector<HTMLInputElement>('input[formcontrolname="numero"]')!;
    expect(document.querySelector(`label[for="${numero.id}"]`)?.textContent).toContain('Número');
    // El foco va al campo que tiene el error, no al primero del bloque
    await esperar();
    expect(document.activeElement).toBe(numero);

    await cambiar('input[formcontrolname="numero"]', '30-71234567-1', 'input');
    await cambiar('input[formcontrolname="razonSocial"]', 'Del Paraná SRL', 'input');
    await cambiar('input[formcontrolname="domicilio"]', 'Corrientes 1250, Santa Fe', 'input');
    await pulsar('Cobrar $4.500');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body.estadoFacturacion).toBe('PENDIENTE_FACTURACION');
    expect(alta.request.body.receptor).toEqual({
      cuit: '30712345671',
      razonSocial: 'Del Paraná SRL',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
      tipoDocumento: null,
      numeroDocumento: null,
      domicilio: 'Corrientes 1250, Santa Fe',
    });
    alta.flush({ datos: venta({ estado: 'COMPLETADA', totalNeto: 4500 }) });
    await esperar();
    const factura = backend.expectOne('comprobantes/facturar');
    expect(factura.request.body).toEqual({ ventaId: 12 });
    factura.flush({ datos: { id: 9, tipo: 'FACTURA' } });
    await esperar();

    expect(abrir).toHaveBeenCalledWith(
      '/api/comprobantes/9/archivo?formato=TIRA',
      '_blank',
      'noopener',
    );
    expect(texto()).toContain('Venta V-00012 registrada por $4.500.');
  });

  it('decisión COMPROBANTE: avisa que la factura queda pendiente de autorización de ARCA', async () => {
    const { backend, texto, pulsar, cambiar, agregar } = await crear();
    await agregar(variante());
    await pulsar('Factura');
    await cambiar('select[formcontrolname="condicionIva"]', 'RESPONSABLE_INSCRIPTO');
    await cambiar('input[formcontrolname="numero"]', '30-71234567-1', 'input');
    await cambiar('input[formcontrolname="razonSocial"]', 'Del Paraná SRL', 'input');
    await cambiar('input[formcontrolname="domicilio"]', 'Corrientes 1250, Santa Fe', 'input');
    await pulsar('Cobrar $4.500');
    backend.expectOne('ventas').flush({ datos: venta({ estado: 'COMPLETADA', totalNeto: 4500 }) });
    await esperar();
    backend
      .expectOne('comprobantes/facturar')
      .flush({ datos: { id: 9, tipo: 'FACTURA', tipoAutorizacion: 'SIN_AUTORIZACION' } });
    await esperar();

    expect(texto()).toContain('Venta V-00012 registrada por $4.500.');
    expect(texto()).toContain(
      'La factura queda pendiente de autorización de ARCA, que se solicita de nuevo desde Facturación.',
    );
  });

  it('decisión COMPROBANTE: informa el motivo con el que ARCA rechazó la factura de la venta', async () => {
    const { backend, texto, pulsar, cambiar, agregar } = await crear();
    await agregar(variante());
    await pulsar('Factura');
    await cambiar('select[formcontrolname="condicionIva"]', 'RESPONSABLE_INSCRIPTO');
    await cambiar('input[formcontrolname="numero"]', '30-71234567-1', 'input');
    await cambiar('input[formcontrolname="razonSocial"]', 'Del Paraná SRL', 'input');
    await cambiar('input[formcontrolname="domicilio"]', 'Corrientes 1250, Santa Fe', 'input');
    await pulsar('Cobrar $4.500');
    backend.expectOne('ventas').flush({ datos: venta({ estado: 'COMPLETADA', totalNeto: 4500 }) });
    await esperar();
    backend.expectOne('comprobantes/facturar').flush(
      {
        status: 409,
        code: 'COMPROBANTE_AUTORIZACION_RECHAZADA',
        mensaje: 'ARCA rechazó la autorización del comprobante.',
        detalle: '10015: El campo DocNro es inválido',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await esperar();

    expect(texto()).toContain('Venta V-00012 registrada por $4.500.');
    expect(texto()).toContain(
      'La factura no se emitió. ARCA rechazó la autorización del comprobante. Motivo informado «10015: El campo DocNro es inválido».',
    );
  });

  it('desde el importe que fija ARCA, pide identificar al comprador antes de registrar la venta', async () => {
    const { backend, texto, pulsar, agregar } = await crear({
      fiscales: fiscales({ montoMaximoTicket: 1000, montoIdentificacionConsumidorFinal: 4000 }),
    });
    await agregar(variante());
    expect(texto()).toContain('El total supera el importe máximo del ticket.');
    expect(texto()).toContain('Datos del comprador');

    await pulsar('Cobrar $4.500');
    expect(texto()).toContain('exige identificar al comprador');
    backend.expectNone('ventas');
  });

  it('atiende los atajos: F8 cambia el medio de pago, Esc quita la última línea y F12 cobra', async () => {
    const { backend, tecla, agregar, store } = await crear();
    await agregar(variante(), variante({ varianteId: 4, codigoSku: 'CRI-077-TRA-350' }));

    await tecla('F8');
    expect(store.medioPago()).toBe('DEBITO');
    await tecla('F8');
    await tecla('F8');
    await tecla('F8');
    expect(store.medioPago()).toBe('EFECTIVO');

    await tecla('Escape');
    expect(store.lineas().map((l) => l.varianteId)).toEqual([3]);

    await tecla('F12');
    backend.expectOne('ventas').flush({ datos: venta({ totalNeto: 4500 }) });
  });

  it('sin los datos fiscales completos, no permite cobrar', async () => {
    const { texto, boton, agregar } = await crear({
      fiscales: fiscales({ cuit: null, razonSocial: null, completos: false }),
    });
    await agregar(variante());
    expect(texto()).toContain('Los datos fiscales del negocio están incompletos.');
    expect(boton('Cobrar')!.disabled).toBe(true);
  });

  it('en teléfono solo consulta el precio y el stock', async () => {
    const { texto, boton } = await crear({ telefono: true });
    expect(texto()).toContain('Consulta de precios y de stock disponible.');
    expect(texto()).toContain('El registro de ventas está disponible en computadoras y tablets.');
    expect(boton('Cobrar')).toBeUndefined();
  });
});
