import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { VarianteDto, VentaDto } from '../data-access/models/redes-sociales.dto';
import VentaRedesSocialesPage from './venta-redes-sociales-page';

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

function venta(cambios: Partial<VentaDto> = {}): VentaDto {
  return {
    id: 12,
    numero: 'V-00012',
    estado: 'ENTREGADA',
    totalNeto: 4500,
    cobroEnProceso: false,
    cobro: null,
    cobrado: 4500,
    diferenciaDeCobro: 0,
    version: 0,
    edicion: { editable: false, motivo: 'PLAZO_VENCIDO', hasta: null },
    ediciones: [],
    entrega: null,
    comprobantes: [{ id: 8, tipo: 'TICKET' }],
    ...cambios,
  } as VentaDto;
}

const ENTREGA = {
  nombreDestinatario: 'Lucía Fernández',
  telefonoContacto: '341 555-0101',
  emailDestinatario: 'lucia@correo.com.ar',
  tipoDocumento: 'DNI',
  numeroDocumento: '30111222',
  direccion: {
    calle: 'San Martín',
    numero: '1450',
    piso: '3',
    departamento: null,
    codigoPostal: '2000',
    localidad: 'Rosario',
    provincia: 'SANTA_FE',
  },
};

async function crear(opciones: { requiereEnvio?: boolean } = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ventas/redes-sociales', component: VentaRedesSocialesPage },
        { path: 'ventas/:id', component: Vacio },
        { path: 'login', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: () => true, limpiar: () => undefined } },
    ],
  });
  const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/redes-sociales');
  await esperar();
  backend.expectOne('datos-fiscales').flush({
    datos: {
      cuit: '30712345671',
      razonSocial: 'Bazar de prueba S.R.L.',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
      puntoVenta: 1,
      alicuotaIvaGeneral: 21,
      preciosIncluyenIva: true,
      montoMaximoTicket: null,
      montoIdentificacionConsumidorFinal: 10_000_000,
      completos: true,
      fechaUltimaModificacion: '2026-11-28T19:42:00.000Z',
    },
  });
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
  backend
    .expectOne((r) => r.url === 'canales-de-venta')
    .flush({
      datos: [
        {
          id: 1,
          nombre: 'MOSTRADOR',
          comisionPorcentaje: 0,
          esAutomatizado: false,
          requiereEnvio: false,
        },
        {
          id: 4,
          nombre: 'REDES_SOCIALES',
          comisionPorcentaje: 0,
          esAutomatizado: false,
          requiereEnvio: opciones.requiereEnvio ?? true,
        },
      ],
      total: 2,
      pagina: 1,
      tamanio: 100,
    });
  await esperar();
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
  const cambiar = async (selector: string, valor: string, evento = 'input') => {
    const campo = raiz.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    campo.value = valor;
    campo.dispatchEvent(new Event(evento, { bubbles: true }));
    await esperar();
    await responderPromociones();
  };
  /** Busca una variante y la agrega a la venta, como lo hace la persona. */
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
    await responderPromociones();
  };
  /** Elige en un select la opción con ese texto. */
  const elegir = (selector: string, opcion: string) => {
    const select = raiz.querySelector(selector) as HTMLSelectElement;
    select.selectedIndex = [...select.options].findIndex((o) => o.text === opcion);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  /** Completa el destinatario, la dirección y el costo del envío. */
  const completarEnvio = async (costo = '1500') => {
    await pulsar('Envío a domicilio');
    await cambiar('[formcontrolname="nombreDestinatario"]', ENTREGA.nombreDestinatario);
    await cambiar('[formcontrolname="telefonoContacto"]', ENTREGA.telefonoContacto);
    await cambiar('[formcontrolname="emailDestinatario"]', ENTREGA.emailDestinatario);
    elegir('[formcontrolname="tipoDocumento"]', 'DNI');
    await cambiar('[formcontrolname="numeroDocumento"]', ENTREGA.numeroDocumento);
    await cambiar('[formcontrolname="calle"]', ENTREGA.direccion.calle);
    await cambiar('[formcontrolname="numero"]', ENTREGA.direccion.numero);
    await cambiar('[formcontrolname="piso"]', ENTREGA.direccion.piso);
    await cambiar('[formcontrolname="codigoPostal"]', ENTREGA.direccion.codigoPostal);
    await cambiar('[formcontrolname="localidad"]', ENTREGA.direccion.localidad);
    elegir('[formcontrolname="provincia"]', 'Santa Fe');
    await cambiar('[name="totalEnvio"]', costo);
  };

  return {
    backend,
    raiz,
    abrir,
    texto,
    boton,
    pulsar,
    cambiar,
    agregar,
    completarEnvio,
    fijarPromocion,
  };
}

describe('VentaRedesSocialesPage', () => {
  afterEach(() => {
    const backend = TestBed.inject(HttpTestingController);
    // Las propuestas de envío sin responder no cambian lo que se registra
    backend.match((r) => r.url === 'tarifas-de-envio/propuesta');
    backend.verify();
    vi.restoreAllMocks();
  });

  it('TARIFA_ENVIO: propone el costo de la tarifa de la provincia y respeta el que se informa', async () => {
    const { backend, raiz, texto, pulsar, agregar, cambiar } = await crear();
    await agregar();
    await pulsar('Envío a domicilio');
    expect(texto()).toContain('Seleccionar la provincia para proponer la tarifa.');
    const provincia = raiz.querySelector('[formcontrolname="provincia"]') as HTMLSelectElement;
    provincia.selectedIndex = [...provincia.options].findIndex((o) => o.text === 'Santa Fe');
    provincia.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(350);
    const propuesta = backend.expectOne((r) => r.url === 'tarifas-de-envio/propuesta');
    expect(propuesta.request.params.get('provincia')).toBe('SANTA_FE');
    expect(propuesta.request.params.get('totalSinEnvio')).toBe('4500');
    propuesta.flush({
      datos: {
        provincia: 'SANTA_FE',
        importe: 2800,
        envioGratis: false,
        diasEntrega: 4,
        fechaEntregaEstimada: '2026-12-17',
      },
    });
    await esperar();
    const costo = raiz.querySelector('[name="totalEnvio"]') as HTMLInputElement;
    expect(costo.value).toBe('2.800');
    expect(texto()).toContain('Tarifa de Santa Fe: $2.800.');
    expect(texto()).toContain('Envío$2.800');

    await cambiar('[name="totalEnvio"]', '1000');
    expect(texto()).toContain('Se informó otro costo.');
    expect(texto()).toContain('Envío$1.000');
  });

  it('CUU12.1: registra una venta con retiro en el local, sin datos de entrega', async () => {
    const { backend, texto, pulsar, agregar, raiz } = await crear();
    expect(texto()).toContain('La venta no tiene productos.');
    await agregar();
    expect(texto()).toContain('Venta en curso con 1 producto y 1 unidad, con retiro en el local.');
    expect(raiz.querySelector('[formcontrolname="nombreDestinatario"]')).toBeNull();

    await pulsar('Registrar venta por $4.500');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body).toEqual({
      canal: 'REDES_SOCIALES',
      medioPago: 'TRANSFERENCIA',
      lineas: [{ varianteId: 3, cantidad: 1, precioUnitario: null, descuentoAplicado: null }],
      totalEnvio: 0,
      entrega: null,
      receptor: null,
    });
    alta.flush({ datos: venta() });
    await esperar();

    expect(texto()).toContain('Venta V-00012 registrada por $4.500.');
    expect(texto()).not.toContain('El envío queda pendiente de despacho.');
    expect(texto()).toContain('La venta no tiene productos.');
  });

  it('CUU12.1: registra una venta con envío, con su destinatario, su dirección y su costo', async () => {
    const { backend, texto, pulsar, agregar, completarEnvio, raiz } = await crear();
    await agregar();
    await completarEnvio();
    expect(texto()).toContain('con envío a domicilio.');
    expect(texto()).toContain('Envío$1.500');

    await pulsar('Registrar venta por $6.000');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body.totalEnvio).toBe(1500);
    expect(alta.request.body.entrega).toEqual(ENTREGA);
    alta.flush({
      datos: venta({ estado: 'COMPLETADA', totalNeto: 6000, entrega: ENTREGA as never }),
    });
    await esperar();

    expect(texto()).toContain('Venta V-00012 registrada por $6.000.');
    expect(texto()).toContain('El envío queda pendiente de despacho.');
    // La pantalla queda lista para la venta siguiente, con retiro en el local
    expect(raiz.querySelector('[formcontrolname="nombreDestinatario"]')).toBeNull();
  });

  it('un envío sin costo se registra con sus datos de entrega', async () => {
    const { backend, pulsar, agregar, completarEnvio } = await crear();
    await agregar();
    await completarEnvio('0');

    await pulsar('Registrar venta por $4.500');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body.totalEnvio).toBe(0);
    expect(alta.request.body.entrega.nombreDestinatario).toBe('Lucía Fernández');
    alta.flush({ datos: venta({ estado: 'COMPLETADA', entrega: ENTREGA as never }) });
  });

  it('PEDIDO: exige el número de documento del destinatario cuando se elige su tipo', async () => {
    const { backend, texto, pulsar, agregar, completarEnvio, cambiar } = await crear();
    await agregar();
    await completarEnvio();
    await cambiar('[formcontrolname="numeroDocumento"]', '');

    await pulsar('Registrar venta por $6.000');
    expect(texto()).toContain('Número de documento');
    expect(
      document.querySelector('[formcontrolname="numeroDocumento"]')?.closest('app-campo')
        ?.textContent,
    ).toContain('obligatorio');
    backend.expectNone('ventas');
  });

  it('con envío, exige el destinatario y la dirección antes de registrar la venta', async () => {
    const { backend, texto, pulsar, agregar, cambiar } = await crear();
    await agregar();
    await pulsar('Envío a domicilio');
    await cambiar('[formcontrolname="codigoPostal"]', '20');

    await pulsar('Registrar venta por $4.500');
    backend.expectNone('ventas');
    expect(texto()).toContain('Campo obligatorio.');
    expect(texto()).toContain('Ingresar 4 dígitos o el código postal argentino de 8 caracteres.');
  });

  it('marca en su campo el error de la entrega que informa la API', async () => {
    const { backend, texto, pulsar, agregar, completarEnvio } = await crear();
    await agregar();
    await completarEnvio();

    await pulsar('Registrar venta por $6.000');
    backend.expectOne('ventas').flush(
      {
        status: 400,
        code: 'VALIDACION',
        mensaje: 'Datos inválidos.',
        campos: { 'entrega.direccion.localidad': 'DEMASIADO_LARGO' },
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await esperar();

    expect(texto()).toContain('Los datos ingresados no son válidos. Revisar los campos marcados.');
    expect(texto()).toContain('Registrar venta por $6.000');
  });

  it('propone la promoción vigente de la línea, que el descuento indicado reemplaza', async () => {
    const { backend, texto, pulsar, cambiar, agregar, fijarPromocion } = await crear();
    fijarPromocion({ nombre: 'Semana de la cristalería', porcentaje: 15, desde: 1 });
    await agregar();
    expect(texto()).toContain('Promoción «Semana de la cristalería» de 15 %');
    expect(texto()).toContain('Registrar venta por $3.825');

    await cambiar('.linea-venta__descuento', '10', 'change');
    expect(texto()).toContain('reemplazada por el descuento indicado');
    await pulsar('Registrar venta por $4.050');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body.lineas[0].descuentoAplicado).toBe(10);
    alta.flush({ datos: venta({ totalNeto: 4050 }) });
  });

  it('si el canal no admite envíos, solo ofrece el retiro en el local', async () => {
    const { texto, boton } = await crear({ requiereEnvio: false });
    expect(boton('Envío a domicilio')).toBeUndefined();
    expect(texto()).toContain(
      'El envío a domicilio se habilita en Configuración, Parámetros, Canales de venta.',
    );
  });

  it('ante el cobro rechazado, cobra la venta pendiente con otro medio', async () => {
    const { backend, texto, pulsar, agregar, boton } = await crear();
    await agregar();
    await pulsar('Débito');
    await pulsar('Registrar venta por $4.500');
    backend.expectOne('ventas').flush({
      datos: venta({ estado: 'PENDIENTE', cobroEnProceso: true, comprobantes: [] }),
    });
    await esperar();
    backend
      .expectOne('ventas/12/confirmar-cobro')
      .flush(
        { status: 409, code: 'VENTA_COBRO_RECHAZADO', mensaje: 'Rechazado.' },
        { status: 409, statusText: 'Conflict' },
      );
    await esperar();

    expect(texto()).toContain('El cobro fue rechazado.');
    expect(texto()).toContain(
      'La venta V-00012 quedó registrada y su cobro con tarjeta de débito fue rechazado.',
    );
    expect(boton('Efectivo')?.getAttribute('aria-pressed')).toBe('true');
    expect((document.querySelector('input[role="combobox"]') as HTMLInputElement).disabled).toBe(
      true,
    );

    await pulsar('Cobrar con otro medio');
    const cambio = backend.expectOne('ventas/12/cambiar-medio-de-pago');
    expect(cambio.request.body).toEqual({ medioPago: 'EFECTIVO' });
    cambio.flush({ datos: venta() });
    await esperar();

    expect(texto()).toContain('Venta V-00012 registrada por $4.500.');
  });

  it('RNS-CMP-05: la factura exige los datos del comprador y se emite al registrar la venta', async () => {
    const { backend, texto, pulsar, agregar, cambiar, abrir } = await crear();
    await agregar();
    await pulsar('Factura');
    await cambiar('[formcontrolname="condicionIva"]', 'RESPONSABLE_INSCRIPTO', 'change');

    await pulsar('Registrar venta por $4.500');
    backend.expectNone('ventas');
    expect(texto()).toContain('Campo obligatorio.');

    await cambiar('[formcontrolname="numero"]', '30-71234567-1');
    await cambiar('[formcontrolname="razonSocial"]', 'Cliente de prueba S.A.');
    await cambiar('[formcontrolname="domicilio"]', 'Corrientes 1250, Santa Fe');
    await pulsar('Registrar venta por $4.500');
    const alta = backend.expectOne('ventas');
    expect(alta.request.body.estadoFacturacion).toBe('PENDIENTE_FACTURACION');
    expect(alta.request.body.receptor.cuit).toBe('30712345671');
    alta.flush({ datos: venta({ estado: 'ENTREGADA', comprobantes: [] }) });
    await esperar();
    const factura = backend.expectOne('comprobantes/facturar');
    expect(factura.request.body).toEqual({ ventaId: 12 });
    factura.flush({ datos: { id: 21, tipo: 'FACTURA' } });
    await esperar();

    await pulsar('Abrir comprobante');
    expect(abrir).toHaveBeenCalledWith('/api/comprobantes/21/archivo', '_blank', 'noopener');
  });

  it('decisión COMPROBANTE: avisa que la factura queda pendiente de autorización de ARCA', async () => {
    const { backend, texto, pulsar, agregar, cambiar } = await crear();
    await agregar();
    await pulsar('Factura');
    await cambiar('[formcontrolname="condicionIva"]', 'RESPONSABLE_INSCRIPTO', 'change');
    await cambiar('[formcontrolname="numero"]', '30-71234567-1');
    await cambiar('[formcontrolname="razonSocial"]', 'Cliente de prueba S.A.');
    await cambiar('[formcontrolname="domicilio"]', 'Corrientes 1250, Santa Fe');
    await pulsar('Registrar venta por $4.500');
    backend.expectOne('ventas').flush({ datos: venta({ estado: 'ENTREGADA', comprobantes: [] }) });
    await esperar();
    backend
      .expectOne('comprobantes/facturar')
      .flush({ datos: { id: 21, tipo: 'FACTURA', tipoAutorizacion: 'SIN_AUTORIZACION' } });
    await esperar();

    expect(texto()).toContain(
      'La factura queda pendiente de autorización de ARCA, que se solicita de nuevo desde Facturación.',
    );
  });

  it('decisión COMPROBANTE: informa el motivo con el que ARCA rechazó la factura de la venta', async () => {
    const { backend, texto, pulsar, agregar, cambiar } = await crear();
    await agregar();
    await pulsar('Factura');
    await cambiar('[formcontrolname="condicionIva"]', 'RESPONSABLE_INSCRIPTO', 'change');
    await cambiar('[formcontrolname="numero"]', '30-71234567-1');
    await cambiar('[formcontrolname="razonSocial"]', 'Cliente de prueba S.A.');
    await cambiar('[formcontrolname="domicilio"]', 'Corrientes 1250, Santa Fe');
    await pulsar('Registrar venta por $4.500');
    backend.expectOne('ventas').flush({ datos: venta({ estado: 'ENTREGADA', comprobantes: [] }) });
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

    expect(texto()).toContain(
      'ARCA rechazó la autorización del comprobante. Motivo informado «10015: El campo DocNro es inválido».',
    );
  });
});
