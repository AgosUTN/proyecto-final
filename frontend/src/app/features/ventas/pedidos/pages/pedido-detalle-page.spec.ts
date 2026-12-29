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
import { DialogoService } from '@shared/ui';
import { CompraTiendaDto, PedidoDetalleDto } from '../data-access/models/pedidos.dto';
import PedidoDetallePage from './pedido-detalle-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

const MEDIDAS = { pesoKg: 1.4, largoCm: 9, anchoCm: 9, altoCm: 24, valorDeclarado: 35600 };
const BULTO = { id: 4, ...MEDIDAS, codigoSeguimiento: null, etiquetaUrl: null };

function pedido(cambios: Partial<PedidoDetalleDto> = {}): PedidoDetalleDto {
  return {
    id: 1,
    ventaId: 12,
    venta: 'V-00012',
    canal: 'REDES_SOCIALES',
    fechaVenta: '2026-12-12T15:00:00.000Z',
    nombreDestinatario: 'Lucía Fernández',
    localidad: 'Rosario',
    provincia: 'SANTA_FE',
    estado: 'PENDIENTE_PREPARACION',
    fechaEntregaEstimada: '2026-12-19',
    demorado: false,
    operadorLogistico: null,
    bultos: 0,
    unidades: 4,
    estadoVenta: 'COMPLETADA',
    direccionDestino: {
      calle: 'San Martín',
      numero: '1450',
      piso: '3',
      departamento: 'B',
      codigoPostal: '2000',
      localidad: 'Rosario',
      provincia: 'SANTA_FE',
    },
    telefonoContacto: '341 555-0142',
    emailDestinatario: null,
    tipoDocumento: 'DNI',
    numeroDocumento: '30123456',
    observaciones: null,
    codigoSeguimiento: null,
    costoEnvioOperador: null,
    totalEnvio: 6800,
    fechaFinPreparacion: null,
    fechaDespacho: null,
    fechaEntrega: null,
    preparadoPor: null,
    valorLineas: 35600,
    lineas: [
      {
        varianteId: 1,
        producto: 'Copa de vino Bordeaux',
        codigoSku: 'CRI-101-TRA-VID-450',
        color: 'Transparente',
        material: 'Vidrio',
        tamanio: '450 ml',
        cantidad: 4,
        subtotal: 35600,
      },
    ],
    detalleBultos: [],
    ...cambios,
  } as PedidoDetalleDto;
}

async function crear(inicial: PedidoDetalleDto, permisos: Permiso[] = ['pedidos:gestionar']) {
  const confirmar = vi.fn(() => of(true));
  const cierre = new Subject<unknown>();
  const abrirDrawer = vi.fn((_componente: unknown, _opciones: { data: unknown }) => ({
    closed: cierre.asObservable(),
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas/pedidos/:id', component: PedidoDetallePage },
          { path: 'ventas/:id', component: Vacio },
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
  await harness.navigateByUrl('/ventas/pedidos/1');
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;
  const responder = async (datos: PedidoDetalleDto) => {
    await esperar();
    backend.expectOne('pedidos/1').flush({ datos });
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
  return { backend, raiz, responder, texto, boton, pulsar, confirmar, abrirDrawer, cierre };
}

describe('PedidoDetallePage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra el destinatario, la dirección y las líneas copiadas de la venta', async () => {
    const { texto, raiz } = await crear(pedido());
    expect(texto()).toContain('Pedido de la venta V-00012');
    expect(texto()).toContain('Pendiente de preparación');
    expect(texto()).toContain('con destino a Lucía Fernández, 2000 Rosario, Santa Fe.');
    expect(texto()).toContain('San Martín 1450, piso 3, departamento B');
    expect(texto()).toContain('DNI30123456');
    expect(texto()).toContain('Copa de vino Bordeaux');
    expect(raiz.querySelector('a[href="/ventas/12"]')).toBeNull();
  });

  it('RNS-ENV-13: antes del despacho, quien ajusta el stock accede al ajuste de cada variante', async () => {
    const { raiz } = await crear(pedido({ estado: 'PREPARADO' }), [
      'pedidos:gestionar',
      'stock:ajustar',
    ]);
    const enlace = raiz.querySelector('a[href^="/inventario/stock"]');
    expect(enlace?.textContent?.trim()).toBe('Ajustar stock');
    expect(enlace?.getAttribute('href')).toContain('variante=1');
  });

  it('sin el permiso de ajustar el stock, no ofrece el ajuste', async () => {
    const { raiz } = await crear(pedido({ estado: 'PREPARADO' }));
    expect(raiz.querySelector('a[href^="/inventario/stock"]')).toBeNull();
  });

  it('enlaza la venta a quien consulta ventas', async () => {
    const { raiz } = await crear(pedido(), ['pedidos:gestionar', 'ventas:leer']);
    expect(raiz.querySelector('a[href="/ventas/12"]')).not.toBeNull();
  });

  it('RNS-ENV-07: sin bultos, no confirma la preparación y registra los bultos propuestos', async () => {
    const { backend, boton, pulsar, abrirDrawer, cierre, responder } = await crear(pedido());
    expect(boton('Confirmar preparación')!.disabled).toBe(true);

    await pulsar('Registrar bultos');
    backend.expectOne('pedidos/1/bulto-propuesto').flush({
      datos: { pesoKg: 1.4, largoCm: 9, anchoCm: 9, altoCm: 24, valorDeclarado: 35600 },
    });
    await esperar();
    expect(abrirDrawer).toHaveBeenCalledTimes(1);
    expect((abrirDrawer.mock.calls[0][1].data as { propuesto: unknown }).propuesto).toEqual({
      pesoKg: 1.4,
      largoCm: 9,
      anchoCm: 9,
      altoCm: 24,
      valorDeclarado: 35600,
    });

    const bulto = MEDIDAS;
    cierre.next([bulto]);
    const guardado = backend.expectOne('pedidos/1/bultos');
    expect(guardado.request.method).toBe('PUT');
    expect(guardado.request.body).toEqual({ bultos: [bulto] });
    guardado.flush({ datos: pedido({ bultos: 1, detalleBultos: [BULTO] }) });
    await responder(pedido({ bultos: 1, detalleBultos: [BULTO] }));
    expect(boton('Confirmar preparación')!.disabled).toBe(false);
    expect(boton('Modificar bultos')).toBeDefined();
  });

  it('RNS-ENV-02: confirma la preparación de un pedido con bultos', async () => {
    const { backend, pulsar, confirmar, responder, texto } = await crear(
      pedido({ bultos: 1, detalleBultos: [BULTO] }),
    );
    await pulsar('Confirmar preparación');
    expect(confirmar).toHaveBeenCalled();
    backend.expectOne('pedidos/1/preparar').flush({ datos: pedido({ estado: 'PREPARADO' }) });
    await responder(pedido({ estado: 'PREPARADO', bultos: 1, detalleBultos: [BULTO] }));
    expect(texto()).toContain('Preparado');
    expect(texto()).toContain('Despachar pedido');
  });

  it('despacha el pedido preparado con el operador y el seguimiento', async () => {
    const { backend, pulsar, abrirDrawer, cierre, responder } = await crear(
      pedido({ estado: 'PREPARADO', bultos: 1, detalleBultos: [BULTO] }),
    );
    await pulsar('Despachar pedido');
    expect(abrirDrawer).toHaveBeenCalledTimes(1);
    const despacho = {
      operadorLogistico: 'ANDREANI',
      codigoSeguimiento: 'AND-123',
      costoEnvioOperador: 5200,
    };
    cierre.next(despacho);
    const solicitud = backend.expectOne('pedidos/1/despachar');
    expect(solicitud.request.body).toEqual(despacho);
    solicitud.flush({ datos: pedido({ estado: 'DESPACHADO' }) });
    await responder(pedido({ estado: 'DESPACHADO', bultos: 1, detalleBultos: [BULTO] }));
  });

  it('RNS-ENV-16: registra la entrega y avisa que la venta pasa a Entregada', async () => {
    const { backend, pulsar, confirmar, responder, texto } = await crear(
      pedido({
        estado: 'DESPACHADO',
        operadorLogistico: 'PROPIO',
        bultos: 1,
        detalleBultos: [BULTO],
      }),
    );
    expect(texto()).not.toContain('Confirmar preparación');
    await pulsar('Registrar entrega');
    expect((confirmar.mock.calls[0] as unknown as [{ mensaje: string }])[0].mensaje).toContain(
      'la venta pasa a Entregada',
    );
    backend.expectOne('pedidos/1/entregar').flush({ datos: pedido({ estado: 'ENTREGADO' }) });
    await responder(
      pedido({ estado: 'ENTREGADO', estadoVenta: 'ENTREGADA', bultos: 1, detalleBultos: [BULTO] }),
    );
    expect(texto()).toContain('Entregado');
    expect(texto()).not.toContain('Editar datos');
  });

  it('muestra el rechazo de una acción en la pantalla', async () => {
    const { backend, pulsar, responder, texto } = await crear(
      pedido({ estado: 'NO_ENTREGADO', bultos: 1, detalleBultos: [BULTO] }),
    );
    await pulsar('Despachar nuevamente');
    backend
      .expectOne('pedidos/1/reintentar')
      .flush(
        { status: 409, code: 'PEDIDO_NO_REINTENTABLE', mensaje: 'Rechazo.' },
        { status: 409, statusText: 'Error' },
      );
    await responder(pedido({ estado: 'CANCELADO', bultos: 1, detalleBultos: [BULTO] }));
    expect(texto()).toContain('Cancelado');
    expect(texto()).not.toContain('Despachar nuevamente');
  });

  describe('Pedido de la tienda online', () => {
    type Seguimiento = NonNullable<CompraTiendaDto['seguimiento']>;
    const seguimiento = (cambios: Partial<Seguimiento> = {}): Seguimiento => ({
      entrega: 'DESPACHADO',
      pedidoId: 1,
      operadorLogistico: 'ANDREANI',
      codigoSeguimiento: '360002487351',
      fechaDespacho: '2026-12-29T18:40:00.000Z',
      fechaListaParaRetirar: null,
      listaParaRetirarPor: null,
      fechaRetiro: null,
      retiroRegistradoPor: null,
      avisos: 'INFORMADO',
      estadoEnTienda: 'DISPATCHED',
      codigoInformado: '360002487351',
      ultimoAviso: '2026-12-29T18:41:00.000Z',
      pendiente: null,
      motivo: null,
      ...cambios,
    });
    const compra = (s: Seguimiento | null): CompraTiendaDto =>
      ({
        id: 7,
        idExterno: '1700000',
        numero: '1050',
        entrega: 'ENVIO',
        estado: 'PAGADA',
        url: 'https://bazar.mitiendanube.com/admin/orders/1700000',
        seguimiento: s,
      }) as CompraTiendaDto;
    const deLaTienda = (cambios: Partial<PedidoDetalleDto> = {}) =>
      pedido({ canal: 'ECOMMERCE_PROPIO', bultos: 1, detalleBultos: [BULTO], ...cambios });

    it('informa lo comunicado a Tiendanube después del envío', async () => {
      const contexto = await crear(
        deLaTienda({ estado: 'DESPACHADO', codigoSeguimiento: '360002487351' }),
      );
      contexto.backend
        .expectOne('tiendanube/compras/venta/12')
        .flush({ datos: compra(seguimiento()) });
      await esperar();
      const texto = contexto.texto();
      expect(texto).toContain('Compra n.º 1050 de Tiendanube.');
      expect(texto).toContain('Informado');
      expect(texto).toContain('Estado en la tiendaEnviada');
      expect(texto).toContain('Código informado360002487351');
      expect(texto).toContain('Aviso al compradorEnviado por Tiendanube');
      expect(contexto.boton('Reintentar ahora')).toBeUndefined();
      const titulos = [...contexto.raiz.querySelectorAll('.detalle__lateral .panel__titulo')].map(
        (h) => h.textContent?.trim(),
      );
      expect(titulos.slice(0, 3)).toEqual(['Envío', 'Tienda online', 'Destinatario']);
    });

    it('informa el aviso que no se concretó y lo reintenta en el momento', async () => {
      const { backend, texto, pulsar } = await crear(deLaTienda({ estado: 'DESPACHADO' }));
      backend.expectOne('tiendanube/compras/venta/12').flush({
        datos: compra(
          seguimiento({
            avisos: 'NO_INFORMADO',
            estadoEnTienda: 'PACKED',
            codigoInformado: null,
            pendiente: {
              tipo: 'DESPACHADO',
              codigoSeguimiento: '360002487351',
              fechaUltimoIntento: '2026-12-29T18:41:00.000Z',
            },
            motivo: 'Tiendanube no respondió.',
          }),
        ),
      });
      await esperar();
      expect(texto()).toContain('No informado');
      expect(texto()).toContain(
        'Despacho con el código 360002487351. Tiendanube no respondió. Se reintenta automáticamente.',
      );
      expect(texto()).toContain('Último intento');

      await pulsar('Reintentar ahora');
      const reintento = backend.expectOne('tiendanube/compras/7/informar-envio');
      expect(reintento.request.method).toBe('POST');
      reintento.flush({ datos: compra(seguimiento()) });
      await esperar();
      backend.expectOne('tiendanube/compras/venta/12').flush({ datos: compra(seguimiento()) });
      await esperar();
      expect(texto()).not.toContain('No informado');
    });

    it('el despacho avisa que se informa a la tienda online', async () => {
      const { backend, pulsar, abrirDrawer } = await crear(deLaTienda({ estado: 'PREPARADO' }));
      backend.expectOne('tiendanube/compras/venta/12').flush({
        datos: compra(seguimiento({ entrega: 'PREPARADO', estadoEnTienda: 'PACKED' })),
      });
      await esperar();
      await pulsar('Despachar pedido');
      expect(abrirDrawer.mock.calls[0][1].data).toMatchObject({ compraTienda: '1050' });
    });

    it('un pedido de otro canal no consulta la tienda', async () => {
      const { texto } = await crear(pedido());
      expect(texto()).not.toContain('Tienda online');
    });
  });
});
