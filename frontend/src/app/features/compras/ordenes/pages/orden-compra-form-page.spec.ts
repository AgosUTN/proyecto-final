import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import {
  HttpHeaders,
  HttpRequest,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Descargas } from '@core/http/descargas';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ToastService } from '@shared/ui';
import { BehaviorSubject } from 'rxjs';
import {
  OrdenCompraDetalleDto,
  ProveedorDetalleDto,
  ProveedorOpcionDto,
  VarianteElegibleDto,
} from '../data-access/models/orden-compra.dto';
import { CLAVE_PRECARGA } from '../data-access/sugerencias';
import OrdenCompraFormPage from './orden-compra-form-page';

@Component({ template: '' })
class Vacio {}

/** Deja correr la navegación, los efectos y la detección de cambios que programa una respuesta. */
const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

const PROVEEDOR_FILA: ProveedorOpcionDto = {
  id: 4,
  razonSocial: 'Cristalería del Sur S.A.',
  cuit: '30500529446',
  condicionTributaria: 'IVA',
  plazoEntregaDias: 7,
  montoMinimoCompra: 150000,
  activo: true,
};
const OTRO_PROVEEDOR: ProveedorOpcionDto = {
  ...PROVEEDOR_FILA,
  id: 5,
  razonSocial: 'Vidriería Norte S.R.L.',
  cuit: '30712345671',
};

function proveedor(cambios: Partial<ProveedorDetalleDto> = {}): ProveedorDetalleDto {
  return {
    ...PROVEEDOR_FILA,
    email: 'ventas@cristaleria.com.ar',
    telefono: '011 4000-1234',
    metodosPago: ['TRANSFERENCIA'],
    tasaInteresMoraAnual: 36,
    condicionPagoHabitual: { id: 2, nombre: '3 cuotas a 30 días' },
    ...cambios,
  };
}

const CONDICION = {
  id: 2,
  nombre: '3 cuotas a 30 días',
  cantidadCuotas: 3,
  diasPrimeraCuota: 30,
  diasEntreCuotas: 30,
  activo: true,
  fechaUltimaModificacion: '2026-11-28T19:42:00.000Z',
};

function variante(cambios: Partial<VarianteElegibleDto> = {}): VarianteElegibleDto {
  return {
    varianteId: 10,
    codigoSku: 'CRI-077-AMB-350',
    productoId: 1,
    producto: 'Copa de vino',
    tipo: 'BIEN',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    costoVigente: 4950,
    disponible: 30,
    pendiente: 0,
    stockMinimo: 12,
    ...cambios,
  };
}

function orden(cambios: Partial<OrdenCompraDetalleDto> = {}): OrdenCompraDetalleDto {
  return {
    id: 77,
    numeroOrden: 'OC-2026-0014',
    fechaEmision: '2026-12-02',
    fechaEntregaEstimada: '2026-12-09',
    estado: 'ENVIADA',
    tipo: 'BIEN',
    proveedorId: 4,
    proveedor: 'Cristalería del Sur S.A.',
    montoTotal: 364800,
    cuitProveedor: '30500529446',
    condicionPagoId: 2,
    condicionPago: '3 cuotas a 30 días',
    cantidadCuotas: 3,
    diasPrimeraCuota: 30,
    diasEntreCuotas: 30,
    tasaInteresMoraAnual: 36,
    observaciones: 'Entregar en el depósito de calle Mitre.',
    usuarioEmision: 'mgarcia',
    motivoCierre: null,
    fechaCierre: null,
    recepciones: [],
    comprobantes: [],
    lineas: [
      {
        id: 1,
        varianteId: 10,
        codigoSku: 'CRI-077-AMB-350',
        productoId: 1,
        producto: 'Copa de vino',
        tipo: 'BIEN',
        color: 'Ámbar',
        material: null,
        tamanio: '350 ml',
        cantidadSolicitada: 48,
        precioUnitario: 4950,
        subtotal: 237600,
        cantidadRecibida: 0,
        cantidadConsumida: 0,
        cantidadFacturada: 0,
        cantidadPendiente: 48,
      },
      {
        id: 2,
        varianteId: 11,
        codigoSku: 'CRI-081-TRA-220',
        productoId: 2,
        producto: 'Copa de champagne',
        tipo: 'BIEN',
        color: 'Transparente',
        material: null,
        tamanio: '220 ml',
        cantidadSolicitada: 24,
        precioUnitario: 5300,
        subtotal: 127200,
        cantidadRecibida: 0,
        cantidadConsumida: 0,
        cantidadFacturada: 0,
        cantidadPendiente: 24,
      },
    ],
    ...cambios,
  };
}

/** Valor de un campo en solo lectura, por su etiqueta. */
function valorDe(raiz: HTMLElement, etiqueta: string): string | undefined {
  const campo = [...raiz.querySelectorAll('app-campo')].find(
    (c) => c.querySelector('.campo__etiqueta')?.textContent?.trim() === etiqueta,
  );
  return campo?.querySelector('.input--lectura')?.textContent?.trim();
}

async function crear(url = '/compras/ordenes/nueva', estado?: Record<string, unknown>) {
  const exito = vi.fn();
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'compras/ordenes', component: Vacio },
          { path: 'compras/ordenes/nueva', component: OrdenCompraFormPage },
          {
            path: 'compras/ordenes/:id/ver',
            component: OrdenCompraFormPage,
            data: { modo: 'lectura' },
          },
          { path: 'sin-permiso', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      {
        provide: AuthStore,
        useValue: { puede: () => true, autenticado: () => true, limpiar: () => undefined },
      },
      { provide: ToastService, useValue: { exito } },
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  if (estado) {
    // Navegación con estado, como la que hace la sugerencia de reposición
    await TestBed.inject(Router).navigateByUrl(url, { state: estado });
    harness.detectChanges();
  } else {
    await harness.navigateByUrl(url);
  }
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const combos = () => [...raiz.querySelectorAll<HTMLInputElement>('input[role="combobox"]')];
  const filas = () => [...raiz.querySelectorAll<HTMLElement>('.lineas__fila')];
  const boton = (nombre: string, contenedor: ParentNode = raiz) =>
    [...contenedor.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === nombre,
    );
  const pulsar = async (nombre: string, contenedor: ParentNode = raiz) => {
    boton(nombre, contenedor)!.click();
    await esperar();
  };
  const enDialogo = () => document.querySelector('.cdk-overlay-container') as HTMLElement;

  /** Escribe en un selector de referencia y responde la búsqueda, como al usar el autocompletado. */
  const buscar = async (combo: HTMLInputElement, q: string, url: string, datos: unknown[]) => {
    combo.focus();
    combo.value = q;
    combo.dispatchEvent(new Event('input', { bubbles: true }));
    // La búsqueda sale después de la espera del selector; con el equipo cargado puede demorar más
    const esBusqueda = (r: HttpRequest<unknown>) =>
      r.url === url && r.params.get('tamanio') !== '1';
    let busquedas = backend.match(esBusqueda);
    for (let intento = 0; busquedas.length === 0 && intento < 40; intento++) {
      await esperar(50);
      busquedas = backend.match(esBusqueda);
    }
    expect(busquedas).toHaveLength(1);
    const solicitud = busquedas[0]!;
    // El selector pide una sola vez el total de registros, para «Abrir la lista completa»
    backend
      .match((r) => r.url === url && r.params.get('tamanio') === '1')
      .forEach((r) => r.flush({ datos: [], total: datos.length, pagina: 1, tamanio: 1 }));
    solicitud.flush({ datos, total: datos.length, pagina: 1, tamanio: 6 });
    await esperar();
    return solicitud.request;
  };
  const opcion = (textoOpcion: string) =>
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) =>
      o.textContent?.includes(textoOpcion),
    );
  const elegir = async (textoOpcion: string) => {
    opcion(textoOpcion)!.click();
    await esperar();
  };

  /** Elige el proveedor y responde sus condiciones y las de su condición habitual. */
  const elegirProveedor = async (
    fila: ProveedorOpcionDto = PROVEEDOR_FILA,
    detalle: ProveedorDetalleDto = proveedor(),
  ) => {
    await buscar(combos()[0], 'cris', 'proveedores', [PROVEEDOR_FILA, OTRO_PROVEEDOR]);
    await elegir(fila.razonSocial);
    backend.expectOne(`proveedores/${fila.id}`).flush({ datos: detalle });
    await esperar();
    if (detalle.condicionPagoHabitual) {
      backend.expectOne(`condiciones-de-pago/${detalle.condicionPagoHabitual.id}`).flush({
        datos: CONDICION,
      });
      await esperar();
    }
  };

  /** Elige la variante de una línea con su selector. */
  const elegirVariante = async (
    indice: number,
    datos: VarianteElegibleDto[],
    textoOpcion: string,
  ) => {
    const solicitud = await buscar(
      filas()[indice].querySelector('input[role="combobox"]') as HTMLInputElement,
      'copa',
      'ordenes-compra/variantes-elegibles',
      datos,
    );
    await elegir(textoOpcion);
    return solicitud;
  };

  const campoDeLinea = (indice: number, control: string) =>
    filas()[indice].querySelector(`[formControlName="${control}"]`) as HTMLInputElement;
  const escribirEnLinea = async (indice: number, control: string, valor: string) => {
    const campo = campoDeLinea(indice, control);
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    campo.dispatchEvent(new Event('blur'));
    await esperar();
  };
  /**
   * Búsqueda de la lista completa de variantes. Responde antes el total que el selector pide una sola vez, para «Abrir la
   * lista completa».
   */
  const pedidoDeLista = () => {
    const pedidos = backend.match((r) => r.url === 'ordenes-compra/variantes-elegibles');
    for (const pedido of pedidos.filter((r) => r.request.params.get('tamanio') === '1')) {
      pedido.flush({ datos: [], total: 0, pagina: 1, tamanio: 1 });
    }
    const busquedas = pedidos.filter((r) => r.request.params.get('tamanio') !== '1');
    expect(busquedas).toHaveLength(1);
    return busquedas[0]!;
  };
  const emitir = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await esperar();
  };

  return {
    harness,
    backend,
    raiz,
    exito,
    texto,
    combos,
    filas,
    boton,
    pulsar,
    enDialogo,
    buscar,
    opcion,
    elegir,
    elegirProveedor,
    elegirVariante,
    campoDeLinea,
    escribirEnLinea,
    pedidoDeLista,
    emitir,
  };
}

describe('Alta de una orden de compra', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('sin proveedor no habilita las líneas', async () => {
    const f = await crear();
    expect(f.texto()).toContain('Nueva orden de compra');
    expect(f.texto()).toContain('Seleccionar el proveedor');
    expect(f.filas()).toHaveLength(0);
    expect(f.boton('Agregar línea')).toBeUndefined();
  });

  it('precarga la condición habitual del proveedor y el costo vigente, y emite la orden con sus líneas', async () => {
    const f = await crear();
    await f.elegirProveedor();

    // Condiciones del proveedor y condición de pago habitual con sus vencimientos
    expect(f.texto()).toContain(
      'CUIT 30-50052944-6. Entrega en 7 días; mínimo de compra $150.000.',
    );
    expect(f.combos()[1].value).toBe('3 cuotas a 30 días');
    expect(f.texto()).toContain(
      'Habitual del proveedor. 3 cuotas, a 30, 60 y 90 días de la factura.',
    );
    expect(f.texto()).toContain('36 %');
    expect(f.filas()).toHaveLength(1);

    const solicitud = await f.elegirVariante(0, [variante()], 'Copa de vino · Ámbar · 350 ml');
    expect(solicitud.params.get('proveedorId')).toBe('4');
    expect(solicitud.params.has('tipo')).toBe(false);
    // El precio se precarga con el costo vigente y puede cambiarse
    expect(f.campoDeLinea(0, 'precioUnitario').value).toBe('4.950');
    expect(f.texto()).toContain('Bienes');

    await f.escribirEnLinea(0, 'cantidadSolicitada', '40');
    await f.escribirEnLinea(0, 'precioUnitario', '5.000,50');
    expect(f.texto()).toContain('$200.020');
    expect(f.texto()).toContain('1 línea, 40 unidades');
    expect(f.texto()).toContain('Alcanza el mínimo de compra de $150.000.');

    const observaciones = f.raiz.querySelector(
      '[formControlName="observaciones"]',
    ) as HTMLTextAreaElement;
    observaciones.value = '  Entregar en el depósito de calle Mitre.  ';
    observaciones.dispatchEvent(new Event('input'));

    expect(f.boton('Emitir orden')).toBeDefined();
    await f.emitir();
    const alta = f.backend.expectOne((r) => r.method === 'POST' && r.url === 'ordenes-compra');
    expect(alta.request.body).toEqual({
      proveedorId: 4,
      condicionPagoId: 2,
      observaciones: 'Entregar en el depósito de calle Mitre.',
      lineas: [{ varianteId: 10, cantidadSolicitada: 40, precioUnitario: 5000.5 }],
    });
    alta.flush({ datos: orden() }, { status: 201, statusText: 'Created' });
    await esperar();

    expect(f.exito).toHaveBeenCalledWith('Orden emitida.');
    expect(TestBed.inject(Router).url).toBe('/compras/ordenes/77/ver');
    f.backend.expectOne('ordenes-compra/77').flush({ datos: orden() });
    await esperar();
  });

  it('CUU5.1: precarga el proveedor, su condición habitual y las líneas de la sugerencia, editables antes de emitir', async () => {
    const champagne = variante({
      varianteId: 11,
      codigoSku: 'CRI-081-TRA-220',
      productoId: 2,
      producto: 'Copa de champagne',
      color: 'Transparente',
      tamanio: '220 ml',
      costoVigente: null,
    });
    const f = await crear('/compras/ordenes/nueva', {
      [CLAVE_PRECARGA]: {
        proveedor: {
          id: 4,
          razonSocial: 'Cristalería del Sur S.A.',
          cuit: '30500529446',
          plazoEntregaDias: 7,
        },
        lineas: [
          { variante: variante({ disponible: 2, pendiente: 3 }), cantidad: 36 },
          { variante: champagne, cantidad: 6 },
        ],
      },
    });
    f.backend.expectOne('proveedores/4').flush({ datos: proveedor() });
    await esperar();
    f.backend.expectOne('condiciones-de-pago/2').flush({ datos: CONDICION });
    await esperar();

    expect(f.texto()).toContain('Orden precargada con la sugerencia de reposición.');
    expect(f.texto()).toContain(
      'Se cargaron 2 líneas con la cantidad elegida y el costo vigente como precio.',
    );
    expect(f.combos()[0].value).toBe('Cristalería del Sur S.A.');
    expect(f.combos()[1].value).toBe('3 cuotas a 30 días');
    expect(f.filas()).toHaveLength(2);
    expect((f.filas()[0].querySelector('input[role="combobox"]') as HTMLInputElement).value).toBe(
      'Copa de vino · Ámbar · 350 ml',
    );
    expect(f.campoDeLinea(0, 'cantidadSolicitada').value).toBe('36');
    expect(f.campoDeLinea(0, 'precioUnitario').value).toBe('4.950');
    // Sin costo vigente, el precio queda por completar
    expect(f.campoDeLinea(1, 'precioUnitario').value).toBe('');
    expect(f.texto()).toContain('Bienes');

    // Las líneas precargadas se editan como cualquier otra
    await f.escribirEnLinea(0, 'cantidadSolicitada', '40');
    await f.escribirEnLinea(1, 'precioUnitario', '5.300');
    await f.emitir();
    const alta = f.backend.expectOne((r) => r.method === 'POST' && r.url === 'ordenes-compra');
    expect(alta.request.body).toEqual({
      proveedorId: 4,
      condicionPagoId: 2,
      observaciones: null,
      lineas: [
        { varianteId: 10, cantidadSolicitada: 40, precioUnitario: 4950 },
        { varianteId: 11, cantidadSolicitada: 6, precioUnitario: 5300 },
      ],
    });
    alta.flush({ datos: orden() }, { status: 201, statusText: 'Created' });
    await esperar();
    f.backend.expectOne('ordenes-compra/77').flush({ datos: orden() });
    await esperar();
  });

  it('un estado de navegación sin la forma de la precarga deja el alta vacía', async () => {
    const f = await crear('/compras/ordenes/nueva', { [CLAVE_PRECARGA]: { proveedor: null } });
    expect(f.texto()).not.toContain('Orden precargada');
    expect(f.filas()).toHaveLength(0);
    expect(f.combos()[0].value).toBe('');
  });

  it('la variante que ya figura en otra línea aparece deshabilitada y la búsqueda se limita al tipo de la orden', async () => {
    const f = await crear();
    await f.elegirProveedor();
    await f.elegirVariante(0, [variante()], 'Copa de vino · Ámbar · 350 ml');
    await f.pulsar('Agregar línea');
    expect(f.filas()).toHaveLength(2);

    const otra = variante({
      varianteId: 11,
      codigoSku: 'CRI-081-TRA-220',
      producto: 'Copa de champagne',
    });
    const solicitud = await f.buscar(
      f.filas()[1].querySelector('input[role="combobox"]') as HTMLInputElement,
      'copa',
      'ordenes-compra/variantes-elegibles',
      [variante(), otra],
    );
    expect(solicitud.params.get('tipo')).toBe('BIEN');

    const repetida = f.opcion('Copa de vino · Ámbar · 350 ml')!;
    expect(repetida.getAttribute('aria-disabled')).toBe('true');
    expect(repetida.textContent).toContain('En la orden');
    repetida.click();
    await esperar();
    expect(f.campoDeLinea(1, 'precioUnitario').value).toBe('');

    await f.elegir('Copa de champagne');
    expect(f.filas()[1].querySelector<HTMLInputElement>('input[role="combobox"]')!.value).toBe(
      'Copa de champagne · Ámbar · 350 ml',
    );
  });

  it('RNS-OC-10: cambiar el proveedor con líneas cargadas pide confirmación y siempre vacía las líneas', async () => {
    const f = await crear();
    await f.elegirProveedor();
    await f.elegirVariante(0, [variante()], 'Copa de vino · Ámbar · 350 ml');

    await f.buscar(f.combos()[0], 'vid', 'proveedores', [PROVEEDOR_FILA, OTRO_PROVEEDOR]);
    await f.elegir('Vidriería Norte S.R.L.');
    expect(f.enDialogo().textContent).toContain(
      'Las variantes de una orden dependen de su proveedor. Al reemplazar a Cristalería del Sur S.A. por ' +
        'Vidriería Norte S.R.L. se quita la línea cargada.',
    );
    // La confirmación no ofrece conservar las líneas con el proveedor nuevo
    const botones = [...f.enDialogo().querySelectorAll('.modal__pie button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(botones).toEqual(expect.arrayContaining(['Cancelar', 'Cambiar proveedor']));
    expect(botones).not.toContain('Conservar las líneas');

    // Al cancelar, el cambio no se aplica: queda el proveedor anterior con sus líneas
    await f.pulsar('Cancelar', f.enDialogo().querySelector('.modal__pie')!);
    expect(f.combos()[0].value).toBe('Cristalería del Sur S.A.');
    expect(f.filas()[0].querySelector<HTMLInputElement>('input[role="combobox"]')!.value).toBe(
      'Copa de vino · Ámbar · 350 ml',
    );

    // Al confirmar, las líneas se vacían y se precarga la condición del nuevo proveedor
    await f.buscar(f.combos()[0], 'vid', 'proveedores', [PROVEEDOR_FILA, OTRO_PROVEEDOR]);
    await f.elegir('Vidriería Norte S.R.L.');
    await f.pulsar('Cambiar proveedor', f.enDialogo());
    f.backend
      .expectOne('proveedores/5')
      .flush({ datos: proveedor({ ...OTRO_PROVEEDOR, condicionPagoHabitual: null }) });
    await esperar();

    expect(f.combos()[0].value).toBe('Vidriería Norte S.R.L.');
    expect(f.filas()).toHaveLength(1);
    expect(f.filas()[0].querySelector<HTMLInputElement>('input[role="combobox"]')!.value).toBe('');
    expect(f.filas()[0].textContent).not.toContain('mín.');
    // La condición era la habitual del proveedor anterior y el nuevo no tiene una: queda sin elegir
    expect(f.combos()[1].value).toBe('');
  });

  it('el cambio de proveedor sin variantes elegidas no pide confirmación', async () => {
    const f = await crear();
    await f.elegirProveedor();
    expect(f.filas()).toHaveLength(1);

    await f.buscar(f.combos()[0], 'vid', 'proveedores', [PROVEEDOR_FILA, OTRO_PROVEEDOR]);
    await f.elegir('Vidriería Norte S.R.L.');
    expect(f.enDialogo().querySelector('.modal__pie')).toBeNull();
    f.backend
      .expectOne('proveedores/5')
      .flush({ datos: proveedor({ ...OTRO_PROVEEDOR, condicionPagoHabitual: null }) });
    await esperar();
    expect(f.combos()[0].value).toBe('Vidriería Norte S.R.L.');
  });

  it('muestra el stock disponible, el mínimo y lo pendiente de la variante de cada línea', async () => {
    const f = await crear();
    await f.elegirProveedor();
    await f.elegirVariante(
      0,
      [variante({ disponible: 4, pendiente: 6, stockMinimo: 12 })],
      'Copa de vino · Ámbar · 350 ml',
    );
    // 4 disponibles + 6 pendientes no alcanzan el mínimo de 12
    let stock = f.filas()[0].querySelector('.orden__stock') as HTMLElement;
    expect(stock.querySelector('.orden__bajo')!.textContent).toContain('4');
    expect(stock.querySelector('.orden__bajo .sr-only')!.textContent).toContain(
      'bajo el stock mínimo',
    );
    expect(stock.textContent).toContain('mín. 12');
    expect(stock.textContent).toContain('6 pendientes');

    await f.pulsar('Agregar línea');
    await f.elegirVariante(
      1,
      [
        variante({
          varianteId: 11,
          codigoSku: 'CRI-081-TRA-220',
          producto: 'Copa de champagne',
          disponible: 9,
          pendiente: 0,
          stockMinimo: 6,
        }),
      ],
      'Copa de champagne',
    );
    stock = f.filas()[1].querySelector('.orden__stock') as HTMLElement;
    expect(stock.querySelector('.orden__stock-cifras')!.textContent).toContain('9');
    expect(stock.textContent).toContain('mín. 6');
    expect(stock.textContent).not.toContain('pendientes');
    expect(stock.querySelector('.orden__bajo')).toBeNull();

    // Una línea sin variante no informa stock
    await f.pulsar('Agregar línea');
    expect(f.filas()[2].querySelector('.orden__stock-cifras')).toBeNull();
    expect(f.filas()[2].querySelector('.orden__stock')!.textContent).toContain('—');
  });

  it('la lista completa de variantes informa el stock y filtra las que están bajo el stock mínimo', async () => {
    const f = await crear();
    await f.elegirProveedor();
    (
      f
        .filas()[0]
        .querySelector(
          '[aria-label="Buscar en la lista completa de variantes"]',
        ) as HTMLButtonElement
    ).click();
    await esperar();
    const lista = f.pedidoDeLista();
    expect(lista.request.params.has('soloBajoMinimo')).toBe(false);
    lista.flush({
      datos: [
        variante({ disponible: 4, pendiente: 0, stockMinimo: 12 }),
        variante({
          varianteId: 11,
          codigoSku: 'CRI-081-TRA-220',
          producto: 'Copa de champagne',
          disponible: 1500,
          pendiente: 24,
          stockMinimo: 6,
        }),
      ],
      total: 2,
      pagina: 1,
      tamanio: 8,
    });
    await esperar();

    const modal = f.enDialogo();
    const encabezados = [...modal.querySelectorAll('th')].map((th) => th.textContent?.trim());
    expect(encabezados).toEqual(
      expect.arrayContaining(['Stock', 'Pendiente', 'Mínimo', 'Costo vigente']),
    );
    expect(modal.textContent).toContain('1.500');

    const filtro = [...modal.querySelectorAll<HTMLLabelElement>('label.check')].find((l) =>
      l.textContent?.includes('Solo bajo el stock mínimo'),
    )!;
    const casilla = filtro.querySelector('input') as HTMLInputElement;
    expect(casilla.checked).toBe(false);
    casilla.click();
    await esperar();
    const filtrada = f.pedidoDeLista();
    expect(filtrada.request.params.get('soloBajoMinimo')).toBe('true');
    expect(filtrada.request.params.get('pagina')).toBe('1');
    filtrada.flush({
      datos: [variante({ disponible: 4, pendiente: 0, stockMinimo: 12 })],
      total: 1,
      pagina: 1,
      tamanio: 8,
    });
    await esperar();
    expect(modal.textContent).not.toContain('Copa de champagne');
  });

  it('no ofrece el filtro del stock mínimo en una orden de servicios', async () => {
    const f = await crear();
    await f.elegirProveedor();
    const flete = variante({
      varianteId: 20,
      codigoSku: 'FLE-001',
      producto: 'Flete',
      tipo: 'SERVICIO',
      color: null,
      tamanio: null,
      costoVigente: 15000,
      disponible: null,
      pendiente: null,
      stockMinimo: null,
    });
    await f.elegirVariante(0, [flete], 'Flete');
    expect(f.filas()[0].querySelector('.orden__stock-cifras')).toBeNull();
    await f.pulsar('Agregar línea');

    (
      f
        .filas()[1]
        .querySelector(
          '[aria-label="Buscar en la lista completa de variantes"]',
        ) as HTMLButtonElement
    ).click();
    await esperar();
    const lista = f.pedidoDeLista();
    expect(lista.request.params.get('tipo')).toBe('SERVICIO');
    lista.flush({ datos: [flete], total: 1, pagina: 1, tamanio: 8 });
    await esperar();
    expect(f.enDialogo().textContent).not.toContain('Solo bajo el stock mínimo');
  });

  it('RNS-OC-09: avisa que el total no alcanza el mínimo del proveedor y no emite la orden', async () => {
    const f = await crear();
    await f.elegirProveedor();
    await f.elegirVariante(0, [variante()], 'Copa de vino · Ámbar · 350 ml');
    await f.escribirEnLinea(0, 'cantidadSolicitada', '24');

    expect(f.texto()).toContain(
      'No alcanza el mínimo de compra del proveedor de $150.000. Faltan $31.200.',
    );
    await f.emitir();
    expect(f.backend.match((r) => r.method === 'POST')).toHaveLength(0);

    await f.escribirEnLinea(0, 'cantidadSolicitada', '48');
    expect(f.texto()).not.toContain('No alcanza el mínimo');
    expect(f.texto()).toContain('3 cuotas estimadas de $79.200.');
  });

  it('muestra los errores de cada línea, propios y de la API, y los cuenta en la barra', async () => {
    const f = await crear();
    await f.elegirProveedor();
    await f.elegirVariante(0, [variante()], 'Copa de vino · Ámbar · 350 ml');
    await f.escribirEnLinea(0, 'cantidadSolicitada', '0');
    await f.pulsar('Agregar línea');

    await f.emitir();
    expect(f.backend.match((r) => r.method === 'POST')).toHaveLength(0);
    expect(f.filas()[0].textContent).toContain('Debe ser mayor que 0.');
    expect(f.filas()[1].textContent).toContain('Seleccionar una variante o quitar la línea.');
    expect(f.texto()).toContain('4 campos requieren corrección en Líneas.');

    // Se quita la línea vacía y se corrige la cantidad: la API rechaza la variante de la primera línea
    (f.filas()[1].querySelector('[aria-label="Quitar la línea 2"]') as HTMLButtonElement).click();
    await esperar();
    await f.escribirEnLinea(0, 'cantidadSolicitada', '40');
    await f.emitir();
    f.backend
      .expectOne((r) => r.method === 'POST')
      .flush(
        {
          status: 409,
          code: 'ORDEN_COMPRA_VARIANTE_DE_OTRO_PROVEEDOR',
          mensaje: 'El producto de la variante no tiene al proveedor de la orden.',
          campos: { 'lineas.0.varianteId': 'ORDEN_COMPRA_VARIANTE_DE_OTRO_PROVEEDOR' },
        },
        { status: 409, statusText: 'Conflict' },
      );
    await esperar();
    expect(f.filas()[0].textContent).toContain(
      'El producto de la variante no tiene al proveedor de la orden entre sus proveedores.',
    );
    expect(f.texto()).toContain('1 campo requiere corrección en Líneas.');
  });
});

describe('Ficha de una orden de compra', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function ver(datos: OrdenCompraDetalleDto) {
    const f = await crear('/compras/ordenes/77/ver');
    f.backend.expectOne('ordenes-compra/77').flush({ datos });
    await esperar();
    return f;
  }

  it('muestra la cabecera en solo lectura, la condición copiada y las cantidades de cada línea', async () => {
    const f = await ver(
      orden({
        estado: 'PARCIALMENTE_RECIBIDA',
        lineas: orden().lineas.map((l, i) =>
          i === 1
            ? {
                ...l,
                cantidadRecibida: 12,
                cantidadConsumida: 12,
                cantidadFacturada: 12,
                cantidadPendiente: 12,
              }
            : {
                ...l,
                cantidadRecibida: 48,
                cantidadConsumida: 48,
                cantidadFacturada: 48,
                cantidadPendiente: 0,
              },
        ),
      }),
    );
    expect(f.texto()).toContain('Orden de compra OC-2026-0014');
    expect(f.texto()).toContain('Parcialmente recibida');
    expect(f.texto()).toContain('Cristalería del Sur S.A. Emitida el 02/12/2026.');
    expect(f.texto()).toContain('3 cuotas, a 30, 60 y 90 días de la factura');
    expect(f.texto()).toContain('09/12/2026');
    expect(valorDe(f.raiz, 'Emitida por')).toBe('mgarcia');
    expect(f.texto()).toContain('2 líneas; 60 de 72 unidades recibidas');
    expect(f.texto()).toContain('$364.800');
    expect(f.raiz.querySelector('form')!.classList).toContain('formulario--lectura');
    expect(f.combos().every((c) => c.disabled)).toBe(true);
    expect(f.boton('Emitir orden')).toBeUndefined();
    expect(f.raiz.querySelector('a[href="/compras/ordenes"]')!.textContent?.trim()).toBe('Volver');
  });

  it('una orden enviada sin documentos se cancela con confirmación', async () => {
    const f = await ver(orden());
    expect(f.texto()).toContain('Puede cancelarse mientras no tenga remitos ni facturas.');
    expect(f.boton('Cerrar con faltante')).toBeUndefined();

    await f.pulsar('Cancelar orden');
    expect(f.enDialogo().textContent).toContain('Se cancelará la orden OC-2026-0014');
    await f.pulsar('Cancelar orden', f.enDialogo().querySelector('.modal__pie')!);
    f.backend
      .expectOne((r) => r.method === 'POST' && r.url === 'ordenes-compra/77/cancelar')
      .flush({ datos: orden({ estado: 'CANCELADA' }) });
    await esperar();
    expect(f.exito).toHaveBeenCalledWith('Orden cancelada.');
    f.backend.expectOne('ordenes-compra/77').flush({ datos: orden({ estado: 'CANCELADA' }) });
    await esperar();
    expect(f.texto()).toContain('Orden cancelada. No admite remitos ni facturas.');
    expect(f.boton('Cancelar orden')).toBeUndefined();
  });

  it('una orden enviada que ya consumió cantidades no ofrece la cancelación y explica por qué', async () => {
    const f = await ver(
      orden({
        lineas: orden().lineas.map((l) => ({ ...l, cantidadConsumida: 10, cantidadFacturada: 10 })),
      }),
    );
    expect(f.boton('Cancelar orden')).toBeUndefined();
    expect(f.texto()).toContain(
      'Ya no puede cancelarse porque tiene un remito o una factura registrados.',
    );
  });

  it('RNS-OC-07: una orden parcialmente recibida se cierra con faltante y un motivo obligatorio', async () => {
    const f = await ver(orden({ estado: 'PARCIALMENTE_RECIBIDA' }));
    expect(f.boton('Cancelar orden')).toBeUndefined();

    await f.pulsar('Cerrar con faltante');
    const drawer = f.enDialogo().querySelector('app-drawer') as HTMLElement;
    expect(drawer.textContent).toContain('Orden OC-2026-0014, de Cristalería del Sur S.A.');
    (drawer.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await esperar();
    expect(drawer.textContent).toContain('Campo obligatorio.');
    expect(f.backend.match((r) => r.method === 'POST')).toHaveLength(0);

    const motivo = drawer.querySelector('textarea') as HTMLTextAreaElement;
    motivo.value = '  El proveedor discontinuó la copa de champagne.  ';
    motivo.dispatchEvent(new Event('input'));
    (drawer.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await esperar();
    const cierre = f.backend.expectOne('ordenes-compra/77/cerrar-con-faltante');
    expect(cierre.request.body).toEqual({
      motivo: 'El proveedor discontinuó la copa de champagne.',
    });
    cierre.flush({ datos: orden({ estado: 'COMPLETADA_CON_FALTANTE' }) });
    await esperar();
    expect(f.exito).toHaveBeenCalledWith('Orden cerrada con faltante.');
    f.backend.expectOne('ordenes-compra/77').flush({
      datos: orden({
        estado: 'COMPLETADA_CON_FALTANTE',
        motivoCierre: 'El proveedor discontinuó la copa de champagne.',
        fechaCierre: '2026-12-10T15:00:00.000Z',
      }),
    });
    await esperar();
    expect(f.texto()).toContain('Completada con faltante');
    expect(f.texto()).toContain('Se cerró el 10/12/2026.');
    expect(f.texto()).toContain('Motivo del cierre con faltante');
    expect(f.boton('Cerrar con faltante')).toBeUndefined();
  });

  it('una orden anterior al registro del emisor no informa quién la emitió', async () => {
    const f = await ver(orden({ usuarioEmision: null }));
    expect(valorDe(f.raiz, 'Emitida por')).toBe('—');
  });

  it('descarga el PDF con el nombre que informa la API y deshabilita la acción mientras descarga', async () => {
    const f = await ver(orden({ estado: 'CANCELADA' }));
    const guardar = vi
      .spyOn(TestBed.inject(Descargas), 'guardar')
      .mockImplementation(() => undefined);

    await f.pulsar('Descargar PDF');
    expect(f.boton('Descargar PDF')!.disabled).toBe(true);
    expect(f.boton('Descargar PDF')!.getAttribute('aria-busy')).toBe('true');
    const pedido = f.backend.expectOne('ordenes-compra/77/archivo');
    expect(pedido.request.responseType).toBe('blob');
    const pdf = new Blob(['%PDF'], { type: 'application/pdf' });
    pedido.flush(pdf, {
      headers: new HttpHeaders({
        'Content-Disposition': 'attachment; filename="oc-2026-0014.pdf"',
      }),
    });
    await esperar();

    expect(guardar).toHaveBeenCalledWith(
      { contenido: pdf, nombre: 'oc-2026-0014.pdf' },
      'oc-2026-0014.pdf',
    );
    expect(f.boton('Descargar PDF')!.disabled).toBe(false);
  });

  it('informa con el catálogo de errores que el PDF requiere los datos fiscales del negocio', async () => {
    const f = await ver(orden());
    const guardar = vi
      .spyOn(TestBed.inject(Descargas), 'guardar')
      .mockImplementation(() => undefined);

    await f.pulsar('Descargar PDF');
    const cuerpo = { status: 409, code: 'DATOS_FISCALES_INCOMPLETOS', mensaje: 'Faltan datos.' };
    f.backend
      .expectOne('ordenes-compra/77/archivo')
      .flush(new Blob([JSON.stringify(cuerpo)], { type: 'application/json' }), {
        status: 409,
        statusText: 'Conflict',
      });
    await esperar();

    expect(guardar).not.toHaveBeenCalled();
    expect(f.texto()).toContain('La acción no se completó.');
    expect(f.texto()).toContain('El CUIT y la razón social del negocio están pendientes.');
    expect(f.boton('Descargar PDF')!.disabled).toBe(false);
  });

  it('una orden completada no ofrece acciones', async () => {
    const f = await ver(orden({ estado: 'COMPLETADA' }));
    expect(f.boton('Cancelar orden')).toBeUndefined();
    expect(f.boton('Cerrar con faltante')).toBeUndefined();
    expect(f.texto()).toContain('Orden completada.');
  });
});
