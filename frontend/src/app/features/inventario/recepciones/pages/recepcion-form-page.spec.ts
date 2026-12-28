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
import { Permiso } from '@core/auth/permisos';
import { diaDeHoy } from '@core/formatters/dia';
import { Descargas } from '@core/http/descargas';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ToastService } from '@shared/ui';
import { BehaviorSubject } from 'rxjs';
import {
  FacturaPorRecibirDto,
  LineaPorRecibirDto,
  LineaRecepcionDto,
  OrdenPorRecibirDto,
  ProveedorOpcionDto,
  RecepcionDetalleDto,
  VarianteProveedorDto,
} from '../data-access/models/recepcion.dto';
import RecepcionFormPage from './recepcion-form-page';

@Component({ template: '' })
class Vacio {}

/** Deja correr la navegación, los efectos y la detección de cambios que programa una respuesta. */
const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

const PROVEEDOR: ProveedorOpcionDto = {
  id: 4,
  razonSocial: 'Cristalería del Sur S.A.',
  cuit: '30500529446',
  condicionTributaria: 'IVA',
  plazoEntregaDias: 7,
  montoMinimoCompra: 150000,
  activo: true,
};
const OTRO_PROVEEDOR: ProveedorOpcionDto = {
  ...PROVEEDOR,
  id: 5,
  razonSocial: 'Vidriería Norte S.R.L.',
  cuit: '30712345671',
};

const VINO = 'Copa de vino · Ámbar · 350 ml';
const CHAMPAGNE = 'Copa de champagne · Transparente · 220 ml';
const JARRA = 'Jarra · Verde';

/** Línea de orden con 48 pendientes y una tolerancia que admite hasta 50. */
function lineaDeOrden(cambios: Partial<LineaPorRecibirDto> = {}): LineaPorRecibirDto {
  return {
    lineaOrdenId: 1,
    varianteId: 10,
    codigoSku: 'CRI-077-AMB-350',
    productoId: 1,
    producto: 'Copa de vino',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    cantidadSolicitada: 48,
    cantidadRecibida: 0,
    cantidadConsumida: 0,
    pendiente: 48,
    maximo: 50,
    toleranciaPorcentaje: 5,
    ...cambios,
  };
}

/** Orden con dos líneas pendientes y una que otro remito ya completó. */
const ORDEN: OrdenPorRecibirDto = {
  id: 77,
  numeroOrden: 'OC-2026-0014',
  fechaEmision: '2026-12-02',
  fechaEntregaEstimada: '2026-12-09',
  estado: 'PARCIALMENTE_RECIBIDA',
  lineas: [
    lineaDeOrden(),
    lineaDeOrden({
      lineaOrdenId: 2,
      varianteId: 11,
      codigoSku: 'CRI-081-TRA-220',
      productoId: 2,
      producto: 'Copa de champagne',
      color: 'Transparente',
      tamanio: '220 ml',
      cantidadSolicitada: 24,
      pendiente: 24,
      maximo: 25,
    }),
    lineaDeOrden({
      lineaOrdenId: 3,
      varianteId: 12,
      codigoSku: 'CRI-090-VER',
      productoId: 3,
      producto: 'Jarra',
      color: 'Verde',
      tamanio: null,
      cantidadSolicitada: 10,
      cantidadRecibida: 10,
      cantidadConsumida: 10,
      pendiente: 0,
      maximo: 0,
    }),
  ],
};

function variante(cambios: Partial<VarianteProveedorDto> = {}): VarianteProveedorDto {
  return {
    varianteId: 20,
    codigoSku: 'CRI-100',
    productoId: 5,
    producto: 'Florero',
    tipo: 'BIEN',
    color: null,
    material: null,
    tamanio: null,
    costoVigente: 9000,
    disponible: 4,
    pendiente: 0,
    stockMinimo: 2,
    ...cambios,
  };
}

function lineaGuardada(cambios: Partial<LineaRecepcionDto> = {}): LineaRecepcionDto {
  return {
    id: 30,
    varianteId: 10,
    codigoSku: 'CRI-077-AMB-350',
    productoId: 1,
    producto: 'Copa de vino',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    lineaOrdenId: 1,
    ordenId: 77,
    numeroOrden: 'OC-2026-0014',
    cantidadSolicitada: 48,
    cantidadRemito: 48,
    cantidadRecibida: 46,
    diferencia: -2,
    estadoProducto: 'CONFORME',
    observacion: null,
    faltante: 0,
    incidencia: false,
    resolucionesPermitidas: [],
    resolucion: null,
    fechaEntregaComprometida: null,
    fechaResolucion: null,
    observacionResolucion: null,
    usuarioResolucion: null,
    ...cambios,
  };
}

function recepcion(cambios: Partial<RecepcionDetalleDto> = {}): RecepcionDetalleDto {
  return {
    id: 9,
    numeroRemito: '0001-00004521',
    fechaRecepcion: '2026-12-10',
    proveedorId: 4,
    proveedor: 'Cristalería del Sur S.A.',
    unidadesRecibidas: 48,
    incidenciasPendientes: 1,
    receptor: 'jperez',
    cuitProveedor: '30500529446',
    observaciones: null,
    fechaRegistro: '2026-12-10T15:20:00.000Z',
    aprobador: null,
    fechaAprobacion: null,
    motivoAprobacion: null,
    tieneRemito: false,
    contraFacturas: false,
    facturas: [],
    ordenes: [
      { id: 77, numeroOrden: 'OC-2026-0014', estado: 'PARCIALMENTE_RECIBIDA', cerrable: true },
    ],
    lineas: [
      lineaGuardada(),
      lineaGuardada({
        id: 31,
        cantidadRemito: 0,
        cantidadRecibida: 2,
        diferencia: 2,
        estadoProducto: 'DANADO',
        observacion: 'Pie astillado.',
        incidencia: true,
        resolucionesPermitidas: ['ACEPTADO', 'DEVOLUCION_AL_PROVEEDOR'],
      }),
    ],
    movimientos: [
      {
        id: 500,
        tipo: 'ENTRADA_COMPRA',
        fecha: '2026-12-10T15:20:00.000Z',
        lineaRecepcionId: 30,
        varianteId: 10,
        codigoSku: 'CRI-077-AMB-350',
        producto: 'Copa de vino',
        cantidad: 46,
        usuario: 'jperez',
      },
    ],
    ...cambios,
  };
}

const TODOS: Permiso[] = [
  'recepciones:registrar',
  'recepciones:resolver',
  'compras:registrar-sin-orden',
  'compras:aprobar-tolerancia',
  'compras:gestionar',
];

async function crear(permisos: Permiso[] = TODOS, url = '/inventario/recepciones/nueva') {
  const exito = vi.fn();
  const errorToast = vi.fn();
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'inventario/recepciones', component: Vacio },
          { path: 'inventario/recepciones/incidencias', component: Vacio },
          { path: 'inventario/recepciones/nueva', component: RecepcionFormPage },
          {
            path: 'inventario/recepciones/:id/ver',
            component: RecepcionFormPage,
            data: { modo: 'lectura' },
          },
          { path: 'compras/ordenes/:id/ver', component: Vacio },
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
      { provide: ToastService, useValue: { exito, error: errorToast } },
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  // La navegación a la ficha reemplaza el elemento: se lee cada vez
  const raiz = () => harness.routeNativeElement as HTMLElement;

  const texto = () => raiz().textContent?.replace(/\s+/g, ' ') ?? '';
  const combos = () => [...raiz().querySelectorAll<HTMLInputElement>('input[role="combobox"]')];
  const filas = () => [...raiz().querySelectorAll<HTMLElement>('.lineas__fila')];
  const textoFila = (indice: number) => filas()[indice].textContent?.replace(/\s+/g, ' ') ?? '';
  const grupos = () =>
    [...raiz().querySelectorAll('.lineas__grupo-titulo')].map((g) => g.textContent?.trim());
  const boton = (nombre: string, contenedor: ParentNode = raiz()) =>
    [...contenedor.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === nombre,
    );
  const pulsar = async (nombre: string, contenedor: ParentNode = raiz()) => {
    boton(nombre, contenedor)!.click();
    await esperar();
  };
  const enDialogo = () => document.querySelector('.cdk-overlay-container') as HTMLElement;

  /** Escribe en un selector de referencia, responde la búsqueda y elige una opción. */
  const elegir = async (
    combo: HTMLInputElement,
    url: string,
    datos: unknown[],
    textoOpcion: string,
  ) => {
    combo.focus();
    combo.value = 'cri';
    combo.dispatchEvent(new Event('input', { bubbles: true }));
    const esBusqueda = (r: HttpRequest<unknown>) =>
      r.url === url && r.params.get('tamanio') !== '1';
    let busquedas = backend.match(esBusqueda);
    for (let intento = 0; busquedas.length === 0 && intento < 40; intento++) {
      await esperar(50);
      busquedas = backend.match(esBusqueda);
    }
    expect(busquedas).toHaveLength(1);
    // El selector pide una sola vez el total de registros, para «Abrir la lista completa»
    backend
      .match((r) => r.url === url && r.params.get('tamanio') === '1')
      .forEach((r) => r.flush({ datos: [], total: datos.length, pagina: 1, tamanio: 1 }));
    busquedas[0]!.flush({ datos, total: datos.length, pagina: 1, tamanio: 6 });
    await esperar();
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((o) => o.textContent?.includes(textoOpcion))!
      .click();
    await esperar();
    return busquedas[0]!.request;
  };
  const elegirProveedor = (fila = PROVEEDOR) =>
    elegir(combos()[0], 'proveedores', [PROVEEDOR, OTRO_PROVEEDOR], fila.razonSocial);
  const elegirOrden = (orden = ORDEN) =>
    elegir(combos()[1], 'recepciones/ordenes-por-recibir', [orden], orden.numeroOrden);
  const elegirFactura = (factura: FacturaPorRecibirDto) =>
    elegir(combos()[1], 'recepciones/facturas-por-recibir', [factura], factura.denominacion);
  const elegirVariante = (indice: number, datos: VarianteProveedorDto) =>
    elegir(
      filas()[indice].querySelector('input[role="combobox"]') as HTMLInputElement,
      'recepciones/variantes',
      [datos],
      datos.producto,
    );
  /** Proveedor y orden elegidos, con las líneas precargadas. */
  const conOrden = async () => {
    await elegirProveedor();
    await elegirOrden();
  };

  const campo = (indice: number, control: string) =>
    filas()[indice].querySelector(`[formControlName="${control}"]`) as HTMLInputElement;
  const escribirEn = async (destino: HTMLInputElement | HTMLTextAreaElement, valor: string) => {
    destino.value = valor;
    destino.dispatchEvent(new Event('input'));
    destino.dispatchEvent(new Event('blur'));
    await esperar();
  };
  const escribir = (indice: number, control: string, valor: string) =>
    escribirEn(campo(indice, control), valor);
  const remito = (valor = '0001-00004521') =>
    escribirEn(raiz().querySelector('[formControlName="numeroRemito"]')!, valor);
  const accionDeLinea = async (indice: number, etiqueta: string) => {
    (
      filas()[indice].querySelector(
        `[aria-label="Acciones de la línea ${indice + 1}"]`,
      ) as HTMLButtonElement
    ).click();
    await esperar();
    [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')]
      .find((b) => b.textContent?.trim() === etiqueta)!
      .click();
    await esperar();
  };
  const adjuntar = async (archivo: File) => {
    const entrada = raiz().querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(entrada, 'files', { value: [archivo], configurable: true });
    entrada.dispatchEvent(new Event('change'));
    await esperar();
  };
  const registrar = async () => {
    (raiz().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await esperar();
  };
  const altas = () => backend.match((r) => r.method === 'POST' && r.url === 'recepciones');
  /** Responde el alta con la recepción guardada y, si corresponde, la consulta de su ficha. */
  const responderFicha = async (datos = recepcion()) => {
    backend.expectOne('recepciones/9').flush({ datos });
    await esperar();
  };

  return {
    backend,
    raiz,
    exito,
    errorToast,
    texto,
    combos,
    filas,
    textoFila,
    grupos,
    boton,
    pulsar,
    enDialogo,
    elegirProveedor,
    elegirOrden,
    elegirFactura,
    elegirVariante,
    conOrden,
    campo,
    escribirEn,
    escribir,
    remito,
    accionDeLinea,
    adjuntar,
    registrar,
    altas,
    responderFicha,
  };
}

const PDF = new File(['%PDF'], 'remito-4521.pdf', { type: 'application/pdf' });

describe('Alta de una recepción', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('sin proveedor no habilita las líneas y propone la fecha de hoy', async () => {
    const f = await crear();
    expect(f.texto()).toContain('Seleccionar el proveedor');
    const fecha = f.raiz().querySelector('[formControlName="fechaRecepcion"]') as HTMLInputElement;
    expect(fecha.value).toBe(diaDeHoy());
    expect(f.filas()).toHaveLength(0);
  });

  it('precarga las líneas de la orden con lo pendiente, agrupadas por orden', async () => {
    const f = await crear();
    await f.elegirProveedor();
    expect(f.texto()).toContain('Seleccionar las órdenes de compra');
    const busqueda = await f.elegirOrden();
    expect(busqueda.params.get('proveedorId')).toBe('4');

    // La línea que otro remito ya completó no se precarga
    expect(f.filas()).toHaveLength(2);
    expect(f.grupos()).toEqual(['OC-2026-0014']);
    expect(f.texto()).toContain('Emitida el 02/12/2026; 2 líneas pendientes');
    expect(f.textoFila(0)).toContain(VINO);
    expect(f.campo(0, 'cantidadRemito').value).toBe('48');
    expect(f.campo(0, 'cantidadRecibida').value).toBe('48');
    expect(f.textoFila(1)).toContain(CHAMPAGNE);
    expect(f.campo(1, 'cantidadRecibida').value).toBe('24');
    expect(f.texto()).toContain('72 unidades conformes');
    expect(f.texto()).toContain('Sin incidencias');
  });

  it('registra el remito con las cantidades corregidas y abre su ficha', async () => {
    const f = await crear();
    await f.conOrden();
    await f.remito('  0001-00004521  ');
    await f.escribir(1, 'cantidadRemito', '20');
    await f.escribir(1, 'cantidadRecibida', '20');
    expect(f.textoFila(1)).toContain('Quedan 4 pendientes en la orden');

    await f.registrar();
    const [alta] = f.altas();
    expect(alta.request.body).toEqual({
      proveedorId: 4,
      numeroRemito: '0001-00004521',
      fechaRecepcion: diaDeHoy(),
      observaciones: null,
      ordenIds: [77],
      facturaIds: [],
      lineas: [
        {
          lineaOrdenId: 1,
          varianteId: 10,
          cantidadRemito: 48,
          cantidadRecibida: 48,
          estadoProducto: 'CONFORME',
          observacion: null,
        },
        {
          lineaOrdenId: 2,
          varianteId: 11,
          cantidadRemito: 20,
          cantidadRecibida: 20,
          estadoProducto: 'CONFORME',
          observacion: null,
        },
      ],
      motivoAprobacion: null,
    });
    alta.flush({ datos: recepcion() }, { status: 201, statusText: 'Created' });
    await esperar();
    expect(f.exito).toHaveBeenCalledWith('Recepción registrada.');
    expect(TestBed.inject(Router).url).toBe('/inventario/recepciones/9/ver');
    await f.responderFicha();
  });

  it('RNS-REC-08: divide una línea por estado y exige la observación de la no conforme', async () => {
    const f = await crear();
    await f.conOrden();
    await f.remito();
    await f.escribir(0, 'cantidadRecibida', '45');
    await f.accionDeLinea(0, 'Dividir por estado');

    expect(f.filas()).toHaveLength(3);
    expect(f.textoFila(1)).toContain('Mismo ítem, otro estado');
    expect(f.textoFila(1)).toContain('Para resolver');
    // La cantidad del remito se informa una sola vez, en la línea conforme
    expect(f.campo(1, 'cantidadRemito').disabled).toBe(true);
    expect(f.campo(1, 'cantidadRemito').value).toBe('0');
    expect(f.campo(1, 'estadoProducto').value).toBe('DANADO');

    await f.escribir(1, 'cantidadRecibida', '2');
    expect(f.texto()).toContain('2 dañadas; 1 faltante según el remito');
    expect(f.texto()).toContain('69 unidades conformes');

    await f.registrar();
    expect(f.altas()).toHaveLength(0);
    expect(f.textoFila(1)).toContain('Obligatoria en una línea no conforme.');

    await f.escribir(1, 'observacion', 'Pie astillado.');
    await f.registrar();
    const [alta] = f.altas();
    const { lineas } = alta.request.body as { lineas: unknown[] };
    expect(lineas.slice(0, 2)).toEqual([
      {
        lineaOrdenId: 1,
        varianteId: 10,
        cantidadRemito: 48,
        cantidadRecibida: 45,
        estadoProducto: 'CONFORME',
        observacion: null,
      },
      {
        lineaOrdenId: 1,
        varianteId: 10,
        cantidadRemito: 0,
        cantidadRecibida: 2,
        estadoProducto: 'DANADO',
        observacion: 'Pie astillado.',
      },
    ]);
    alta.flush({ datos: recepcion() }, { status: 201, statusText: 'Created' });
    await esperar();
    await f.responderFicha();
  });

  it('al quitar la línea conforme, la cantidad del remito pasa a la que queda del ítem', async () => {
    const f = await crear();
    await f.conOrden();
    await f.accionDeLinea(0, 'Dividir por estado');
    await f.accionDeLinea(0, 'Quitar línea');
    expect(f.filas()).toHaveLength(2);
    expect(f.campo(0, 'estadoProducto').value).toBe('DANADO');
    expect(f.campo(0, 'cantidadRemito').disabled).toBe(false);
    expect(f.campo(0, 'cantidadRemito').value).toBe('48');
  });

  it('RNS-REC-04: una variante fuera de las órdenes va en su grupo y requiere la aprobación', async () => {
    const f = await crear();
    await f.conOrden();
    await f.remito();
    await f.pulsar('Agregar variante que no está en las órdenes');
    const busqueda = await f.elegirVariante(2, variante());
    expect(busqueda.params.get('proveedorId')).toBe('4');
    expect(f.grupos()).toEqual(['OC-2026-0014', 'Fuera de las órdenes']);

    await f.escribir(2, 'cantidadRemito', '3');
    await f.escribir(2, 'cantidadRecibida', '3');
    expect(f.textoFila(2)).toContain('la variante no figura en las órdenes');

    await f.escribirEn(
      f.raiz().querySelector('[formControlName="motivoAprobacion"]')!,
      'El proveedor las envió sin cargo.',
    );
    await f.registrar();
    const [alta] = f.altas();
    expect(alta.request.body).toMatchObject({
      motivoAprobacion: 'El proveedor las envió sin cargo.',
    });
    expect((alta.request.body as { lineas: unknown[] }).lineas[2]).toMatchObject({
      lineaOrdenId: null,
      varianteId: 20,
      cantidadRemito: 3,
    });
    alta.flush({ datos: recepcion() }, { status: 201, statusText: 'Created' });
    await esperar();
    await f.responderFicha();
  });

  it('una variante de la orden que ya no tenía pendiente pasa a la línea de esa orden', async () => {
    const f = await crear();
    await f.conOrden();
    await f.pulsar('Agregar variante que no está en las órdenes');
    await f.elegirVariante(
      2,
      variante({ varianteId: 12, codigoSku: 'CRI-090-VER', producto: 'Jarra', color: 'Verde' }),
    );
    expect(f.grupos()).toEqual(['OC-2026-0014']);
    expect(f.textoFila(2)).toContain(JARRA);
    await f.escribir(2, 'cantidadRemito', '1');
    await f.escribir(2, 'cantidadRecibida', '1');
    expect(f.textoFila(2)).toContain('la orden no admite más unidades');
  });

  it('con compras:aprobar-tolerancia, superar el máximo pide el motivo', async () => {
    const f = await crear();
    await f.conOrden();
    await f.remito();
    await f.escribir(0, 'cantidadRemito', '60');
    await f.escribir(0, 'cantidadRecibida', '60');
    expect(f.textoFila(0)).toContain('la orden admite hasta 50 (5 %)');
    expect(f.texto()).toContain('La recepción supera la tolerancia de cantidad en 1 línea.');
    expect(f.boton('Registrar con aprobación')).toBeDefined();

    await f.registrar();
    expect(f.altas()).toHaveLength(0);
    const motivo = f
      .raiz()
      .querySelector('[formControlName="motivoAprobacion"]') as HTMLTextAreaElement;
    expect(motivo.closest('app-campo')?.textContent).toContain('Campo obligatorio.');

    await f.escribirEn(motivo, 'Acordado con el proveedor.');
    await f.registrar();
    const [alta] = f.altas();
    expect(alta.request.body).toMatchObject({ motivoAprobacion: 'Acordado con el proveedor.' });
    alta.flush({ datos: recepcion() }, { status: 201, statusText: 'Created' });
    await esperar();
    await f.responderFicha();
  });

  it('sin compras:aprobar-tolerancia, el aviso lo explica y la recepción no se registra', async () => {
    const f = await crear(['recepciones:registrar']);
    await f.conOrden();
    await f.remito();
    await f.escribir(0, 'cantidadRemito', '60');
    await f.escribir(0, 'cantidadRecibida', '60');
    expect(f.texto()).toContain('La sesión no tiene el permiso para aprobar tolerancias');
    expect(f.raiz().querySelector('[formControlName="motivoAprobacion"]')).toBeNull();
    expect(f.boton('Registrar recepción')).toBeDefined();
    await f.registrar();
    expect(f.altas()).toHaveLength(0);
  });

  it('admite recibir más que el remito hasta el máximo de la orden', async () => {
    const f = await crear();
    await f.conOrden();
    await f.remito();
    await f.escribir(0, 'cantidadRecibida', '50');
    expect(f.textoFila(0)).not.toContain('Supera');
    await f.escribir(0, 'cantidadRecibida', '51');
    expect(f.textoFila(0)).toContain('Supera lo admitido.');
    await f.registrar();
    expect(f.altas()).toHaveLength(0);
  });

  it('muestra el máximo actual si otra recepción consumió la orden mientras se cargaba', async () => {
    const f = await crear();
    await f.conOrden();
    await f.remito();
    await f.registrar();
    const [alta] = f.altas();
    alta.flush(
      {
        status: 409,
        code: 'RECEPCION_TOLERANCIA_SUPERADA',
        mensaje: 'La recepción supera la tolerancia.',
        excesos: [{ campo: 'lineas.0.cantidadRemito', maximo: 10, exceso: 38 }],
      },
      { status: 409, statusText: 'Conflict' },
    );
    await esperar();
    expect(f.textoFila(0)).toContain('la orden admite hasta 10');
    expect(f.boton('Registrar con aprobación')).toBeDefined();
  });

  it('RNS-REC-01: marca el número de remito que el proveedor ya tiene registrado', async () => {
    const f = await crear();
    await f.conOrden();
    await f.remito();
    await f.registrar();
    const [alta] = f.altas();
    alta.flush(
      {
        status: 409,
        code: 'RECEPCION_REMITO_DUPLICADO',
        mensaje: 'Remito duplicado.',
        campos: { numeroRemito: 'RECEPCION_REMITO_DUPLICADO' },
      },
      { status: 409, statusText: 'Conflict' },
    );
    await esperar();
    const numero = f.raiz().querySelector('[formControlName="numeroRemito"]')!;
    expect(numero.closest('app-campo')?.querySelector('.campo__error')).not.toBeNull();
  });

  it('sin compras:registrar-sin-orden no ofrece la opción y exige una orden', async () => {
    const f = await crear(['recepciones:registrar']);
    await f.elegirProveedor();
    expect(f.raiz().querySelector('[formControlName="sinOrden"]')).toBeNull();
    await f.remito();
    await f.registrar();
    expect(f.altas()).toHaveLength(0);
    expect(f.texto()).toContain('Seleccionar al menos una orden de compra.');
  });

  it('con compras:registrar-sin-orden registra la recepción sin órdenes ni control de tolerancia', async () => {
    const f = await crear(['recepciones:registrar', 'compras:registrar-sin-orden']);
    await f.elegirProveedor();
    (f.raiz().querySelector('[formControlName="sinOrden"]') as HTMLInputElement).click();
    await esperar();
    expect(f.texto()).toContain('Sin orden de compra');
    expect(f.filas()).toHaveLength(1);

    await f.remito();
    await f.elegirVariante(0, variante());
    await f.escribir(0, 'cantidadRemito', '300');
    await f.escribir(0, 'cantidadRecibida', '300');
    expect(f.texto()).not.toContain('Supera la tolerancia');
    await f.registrar();
    const [alta] = f.altas();
    expect(alta.request.body).toMatchObject({
      ordenIds: [],
      facturaIds: [],
      lineas: [{ lineaOrdenId: null, varianteId: 20, cantidadRemito: 300 }],
      motivoAprobacion: null,
    });
    alta.flush({ datos: recepcion({ ordenes: [] }) }, { status: 201, statusText: 'Created' });
    await esperar();
    await f.responderFicha(recepcion({ ordenes: [] }));
  });

  it('cambiar el proveedor con líneas cargadas pide confirmación y vacía las órdenes y las líneas', async () => {
    const f = await crear();
    await f.conOrden();
    await f.elegirProveedor(OTRO_PROVEEDOR);
    expect(f.enDialogo().textContent).toContain(
      'se quitan los documentos seleccionados y las líneas cargadas',
    );
    await f.pulsar('Cancelar', f.enDialogo().querySelector('.modal__pie')!);
    expect(f.combos()[0].value).toBe('Cristalería del Sur S.A.');
    expect(f.filas()).toHaveLength(2);

    await f.elegirProveedor(OTRO_PROVEEDOR);
    await f.pulsar('Cambiar proveedor', f.enDialogo());
    expect(f.combos()[0].value).toBe('Vidriería Norte S.R.L.');
    expect(f.filas()).toHaveLength(0);
    expect(f.raiz().querySelector('[aria-label="Quitar OC-2026-0014"]')).toBeNull();
  });

  it('quitar una orden quita sus líneas', async () => {
    const f = await crear();
    await f.conOrden();
    (f.raiz().querySelector('[aria-label="Quitar OC-2026-0014"]') as HTMLButtonElement).click();
    await esperar();
    expect(f.filas()).toHaveLength(0);
  });

  it('sube el remito escaneado después de guardar la recepción', async () => {
    const f = await crear();
    await f.conOrden();
    await f.remito();
    await f.adjuntar(new File(['x'], 'notas.txt', { type: 'text/plain' }));
    expect(f.texto()).toContain('El archivo debe ser un PDF o una imagen');
    await f.adjuntar(PDF);
    expect(f.texto()).toContain('remito-4521.pdf');

    await f.registrar();
    f.backend.expectNone('recepciones/9/remito');
    f.altas()[0].flush({ datos: recepcion() }, { status: 201, statusText: 'Created' });
    await esperar();
    const subida = f.backend.expectOne('recepciones/9/remito');
    expect(subida.request.body).toBe(PDF);
    expect(subida.request.headers.get('Content-Type')).toBe('application/pdf');
    subida.flush({ datos: recepcion({ tieneRemito: true }) });
    await esperar();
    expect(f.exito).toHaveBeenCalledWith('Recepción registrada.');
    await f.responderFicha(recepcion({ tieneRemito: true }));
    expect(f.boton('Descargar remito')).toBeDefined();
  });

  it('si la subida falla, la recepción queda registrada y la ficha ofrece adjuntarlo', async () => {
    const f = await crear();
    await f.conOrden();
    await f.remito();
    await f.adjuntar(PDF);
    await f.registrar();
    f.altas()[0].flush({ datos: recepcion() }, { status: 201, statusText: 'Created' });
    await esperar();
    f.backend
      .expectOne('recepciones/9/remito')
      .flush(
        { status: 500, code: 'ERROR_INTERNO', mensaje: 'Error.' },
        { status: 500, statusText: 'Error' },
      );
    await esperar();
    expect(f.errorToast).toHaveBeenCalledWith(
      expect.stringContaining('Recepción registrada sin el remito escaneado.'),
    );
    expect(TestBed.inject(Router).url).toBe('/inventario/recepciones/9/ver');
    await f.responderFicha();

    expect(f.boton('Adjuntar remito')).toBeDefined();
    await f.adjuntar(PDF);
    f.backend.expectOne('recepciones/9/remito').flush({ datos: recepcion({ tieneRemito: true }) });
    await esperar();
    expect(f.exito).toHaveBeenCalledWith('Remito adjuntado.');
    await f.responderFicha(recepcion({ tieneRemito: true }));
    expect(f.boton('Descargar remito')).toBeDefined();
  });
});

describe('Ficha de una recepción', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function ver(datos = recepcion(), permisos: Permiso[] = TODOS) {
    const f = await crear(permisos, '/inventario/recepciones/9/ver');
    await f.responderFicha(datos);
    return f;
  }

  it('muestra la cabecera, las órdenes, las líneas con su estado y los movimientos de stock', async () => {
    const f = await ver();
    expect(f.texto()).toContain('Remito 0001-00004521');
    expect(f.texto()).toContain('Con incidencias');
    expect(f.texto()).toContain('Tiene 1 incidencia para resolver.');
    expect(f.raiz().querySelector('.formulario--lectura')).not.toBeNull();

    const [lineas, movimientos] = [...f.raiz().querySelectorAll('app-detalle-recepcion table')];
    expect(lineas.textContent).toContain('OC-2026-0014');
    expect(lineas.textContent).toContain('Parcialmente recibida');
    expect(lineas.textContent).toContain('Pie astillado.');
    expect(lineas.textContent).toContain('Para resolver');
    expect(movimientos.textContent).toContain('+46');
    expect(f.raiz().querySelector('a[href="/compras/ordenes/77/ver"]')).not.toBeNull();
    expect(
      f.raiz().querySelector('a[href="/inventario/recepciones/incidencias?recepcionId=9"]'),
    ).not.toBeNull();
    expect(f.boton('Registrar recepción')).toBeUndefined();
  });

  it('muestra la resolución de cada incidencia', async () => {
    const base = recepcion();
    const f = await ver({
      ...base,
      incidenciasPendientes: 0,
      lineas: [
        base.lineas[0],
        {
          ...base.lineas[1],
          resolucion: 'ESPERAR_REPOSICION',
          usuarioResolucion: 'mgarcia',
          fechaResolucion: '2026-12-11T14:00:00.000Z',
          fechaEntregaComprometida: '2026-12-20',
          observacionResolucion: 'Confirmado por correo electrónico.',
        },
      ],
    });
    expect(f.texto()).toContain('mgarcia, 11/12/2026.');
    expect(f.texto()).toContain('Entrega comprometida para el 20/12/2026.');
    expect(f.texto()).toContain('Confirmado por correo electrónico.');
    expect(f.texto()).not.toContain('Con incidencias');
  });

  it('descarga el remito con el nombre que informa la API', async () => {
    const f = await ver(recepcion({ tieneRemito: true }));
    const guardar = vi
      .spyOn(TestBed.inject(Descargas), 'guardar')
      .mockImplementation(() => undefined);
    await f.pulsar('Descargar remito');
    const contenido = new Blob(['%PDF'], { type: 'application/pdf' });
    f.backend.expectOne('recepciones/9/remito/archivo').flush(contenido, {
      headers: new HttpHeaders({
        'Content-Disposition': 'attachment; filename="remito-0001-00004521.pdf"',
      }),
    });
    await esperar();
    expect(guardar).toHaveBeenCalledWith(
      { contenido, nombre: 'remito-0001-00004521.pdf' },
      'remito-0001-00004521',
    );
  });

  it('sin los permisos no ofrece resolver, adjuntar ni abrir la orden', async () => {
    const f = await ver(recepcion(), []);
    expect(f.boton('Adjuntar remito')).toBeUndefined();
    expect(f.raiz().querySelector('a[href^="/inventario/recepciones/incidencias"]')).toBeNull();
    expect(f.raiz().querySelector('a[href="/compras/ordenes/77/ver"]')).toBeNull();
  });

  it('informa que la recepción no existe', async () => {
    const f = await crear(TODOS, '/inventario/recepciones/9/ver');
    f.backend
      .expectOne('recepciones/9')
      .flush(
        { status: 404, code: 'NO_ENCONTRADO', mensaje: 'No encontrado.' },
        { status: 404, statusText: 'Not Found' },
      );
    await esperar();
    expect(f.texto()).toContain('La recepción solicitada no existe');
  });
});

describe('Recepción contra las facturas que llegaron antes', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  const factura = (cambios: Partial<FacturaPorRecibirDto> = {}): FacturaPorRecibirDto => ({
    id: 50,
    denominacion: 'FA-A 0001-00001234',
    fechaEmision: '2026-12-08',
    ordenId: 77,
    numeroOrden: 'OC-2026-0014',
    lineas: [
      {
        lineaFacturaId: 500,
        lineaOrdenId: 1,
        varianteId: 10,
        codigoSku: 'CRI-077-AMB-350',
        productoId: 1,
        producto: 'Copa de vino',
        color: 'Ámbar',
        material: null,
        tamanio: '350 ml',
        cantidadFacturada: 30,
        pendiente: 30,
        porConsumir: 0,
      },
    ],
    ...cambios,
  });

  const contraFactura = async () => {
    const f = await crear();
    await f.elegirProveedor();
    await f.pulsar('Facturas');
    await f.elegirFactura(factura());
    return f;
  };

  it('precarga lo que las facturas esperan, agrupado por su orden', async () => {
    const f = await contraFactura();
    expect(f.filas()).toHaveLength(1);
    expect(f.grupos()).toEqual(['OC-2026-0014']);
    expect(f.texto()).toContain('FA-A 0001-00001234');
    expect(f.campo(0, 'cantidadRemito').value).toBe('30');
    expect(f.texto()).toContain('Pendiente en las facturas');
  });

  it('registra el remito con las facturas, sin órdenes ni aprobación de tolerancia', async () => {
    const f = await contraFactura();
    await f.remito();
    await f.registrar();
    const [alta] = f.altas();
    expect(alta.request.body).toMatchObject({
      ordenIds: [],
      facturaIds: [50],
      motivoAprobacion: null,
      lineas: [{ lineaOrdenId: 1, varianteId: 10, cantidadRemito: 30, cantidadRecibida: 30 }],
    });
    alta.flush(
      { datos: recepcion({ contraFacturas: true }) },
      { status: 201, statusText: 'Created' },
    );
    await esperar();
    await f.responderFicha(recepcion({ contraFacturas: true }));
  });

  it('un remito mayor que lo facturado espera otra factura y no pide aprobación', async () => {
    const f = await contraFactura();
    await f.escribir(0, 'cantidadRemito', '34');
    await f.escribir(0, 'cantidadRecibida', '34');
    expect(f.textoFila(0)).toContain('4 unidades más que las facturas');
    expect(f.boton('Registrar con aprobación')).toBeUndefined();
  });

  it('cambiar de documento con facturas elegidas pide confirmación y, al cancelar, las conserva', async () => {
    const f = await contraFactura();
    await f.pulsar('Órdenes');
    expect(f.enDialogo().textContent).toContain('Cambiar los documentos del remito');
    await f.pulsar('Cancelar', f.enDialogo());
    expect(f.filas()).toHaveLength(1);
  });
});
