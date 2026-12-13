import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import {
  ProveedorConSugerenciasDto,
  SugerenciaReposicionDto,
} from '../data-access/models/orden-compra.dto';
import { CLAVE_PRECARGA, PrecargaOrden } from '../data-access/sugerencias';
import SugerenciasPage from './sugerencias-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

const PROVEEDORES: ProveedorConSugerenciasDto[] = [
  {
    proveedorId: 5,
    razonSocial: 'Bazar Mayorista S.R.L.',
    cuit: '30712345671',
    plazoEntregaDias: 0,
    variantes: 1,
  },
  {
    proveedorId: 4,
    razonSocial: 'Cristalería del Sur S.A.',
    cuit: '30500529446',
    plazoEntregaDias: 7,
    variantes: 2,
  },
];

function sugerencia(cambios: Partial<SugerenciaReposicionDto> = {}): SugerenciaReposicionDto {
  return {
    varianteId: 10,
    codigoSku: 'CRI-077-AMB-350',
    productoId: 1,
    producto: 'Copa de vino',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    disponible: 2,
    pendiente: 3,
    stockMinimo: 12,
    vendidas: 45,
    cantidadSugerida: 25,
    costoVigente: 4950,
    bajaConfianza: false,
    ...cambios,
  };
}

const SUGERENCIAS = [
  sugerencia(),
  sugerencia({
    varianteId: 11,
    codigoSku: 'CRI-081-TRA-220',
    productoId: 2,
    producto: 'Copa de champagne',
    color: 'Transparente',
    tamanio: '220 ml',
    disponible: 1,
    pendiente: 0,
    stockMinimo: 6,
    vendidas: 0,
    cantidadSugerida: 5,
    costoVigente: null,
    bajaConfianza: true,
  }),
];

async function crear(
  url = '/compras/ordenes/sugerencias',
  permisos: Permiso[] = ['compras:gestionar', 'proveedores:gestionar'],
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'compras/ordenes', component: Vacio },
          { path: 'compras/ordenes/sugerencias', component: SugerenciasPage },
          { path: 'compras/ordenes/nueva', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = () => harness.routeNativeElement as HTMLElement;

  const texto = () => raiz().textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string) =>
    [...raiz().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === nombre,
    );
  const responderProveedores = async (datos = PROVEEDORES) => {
    backend.expectOne('ordenes-compra/sugerencias/proveedores').flush({ datos });
    await esperar();
  };
  const responderSugerencias = async (proveedorId: number, datos = SUGERENCIAS) => {
    const pedido = backend.expectOne((r) => r.url === 'ordenes-compra/sugerencias');
    expect(pedido.request.params.get('proveedorId')).toBe(String(proveedorId));
    pedido.flush({ datos });
    await esperar();
  };
  const cantidades = () =>
    [...raiz().querySelectorAll<HTMLInputElement>('input.linea-venta__cantidad')].map(
      (i) => i.value,
    );
  const escribirCantidad = async (indice: number, valor: string) => {
    const campo = raiz().querySelectorAll<HTMLInputElement>('input.linea-venta__cantidad')[indice];
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
    await esperar();
  };
  const casilla = (descripcion: string) =>
    raiz().querySelector<HTMLInputElement>(`input[aria-label="Seleccionar ${descripcion}"]`)!;

  return {
    backend,
    router,
    raiz,
    texto,
    boton,
    responderProveedores,
    responderSugerencias,
    cantidades,
    escribirCantidad,
    casilla,
  };
}

describe('Sugerencias de reposición', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('sin proveedor elegido propone empezar por el que tiene más variantes sugeridas', async () => {
    const f = await crear();
    await f.responderProveedores();

    expect(f.texto()).toContain('2 proveedores tienen variantes bajo el stock mínimo.');
    expect(f.texto()).toContain('Seleccionar un proveedor');
    expect(f.backend.match((r) => r.url === 'ordenes-compra/sugerencias')).toHaveLength(0);

    f.boton('Revisar Cristalería del Sur S.A.')!.click();
    await esperar();
    expect(f.router.url).toBe('/compras/ordenes/sugerencias?proveedorId=4');
    await f.responderSugerencias(4);
    expect(f.texto()).toContain('2 variantes de Cristalería del Sur S.A. bajo el stock mínimo');
  });

  it('sin proveedores con sugerencias lo informa', async () => {
    const f = await crear();
    await f.responderProveedores([]);
    expect(f.texto()).toContain('Sin reposiciones para sugerir');
    expect(f.texto()).toContain('Todas las variantes de bienes alcanzan el stock mínimo');
  });

  it('muestra la tabla con las columnas de la sugerencia, todas seleccionadas y con la cantidad sugerida', async () => {
    const f = await crear('/compras/ordenes/sugerencias?proveedorId=4');
    await f.responderProveedores();
    await f.responderSugerencias(4);

    expect(f.texto()).toContain(
      '2 variantes de Cristalería del Sur S.A. bajo el stock mínimo, contando lo pendiente de recibir. Cada cantidad cubre 30 días de venta más el plazo de entrega del proveedor, de 7 días.',
    );
    expect(f.texto()).toContain('Copa de vino · Ámbar · 350 ml');
    expect(f.texto()).toContain('CRI-077-AMB-350');
    expect(f.texto()).toContain('$4.950');
    expect(f.texto()).toContain('Sin costo');
    expect(f.texto()).toContain('Vendidas en 90 días');
    // Baja confianza: sello y aviso en la fila, y un resumen sobre la tabla
    expect(f.texto()).toContain('Baja confianza');
    expect(f.texto()).toContain(
      'Sin ventas en los últimos 90 días: la cantidad solo repone el stock mínimo.',
    );
    expect(f.texto()).toContain('1 variante no registra ventas en los últimos 90 días');
    expect(f.cantidades()).toEqual(['25', '5']);
    expect(f.casilla('Copa de vino · Ámbar · 350 ml').checked).toBe(true);
    expect(f.casilla('Copa de champagne · Transparente · 220 ml').checked).toBe(true);
    expect(f.texto()).toContain('2 seleccionados');
    expect(f.boton('Crear orden con las seleccionadas')).toBeDefined();
  });

  it('una cantidad que no es un entero de 1 a 100.000 impide crear la orden', async () => {
    const f = await crear('/compras/ordenes/sugerencias?proveedorId=4');
    await f.responderProveedores();
    await f.responderSugerencias(4);

    await f.escribirCantidad(0, '2,5');
    expect(f.texto()).toContain('Cantidades a corregir.');
    expect(f.boton('Crear orden con las seleccionadas')!.disabled).toBe(true);

    // La fila con error deja de contar si se quita de la selección
    f.casilla('Copa de vino · Ámbar · 350 ml').click();
    await esperar();
    expect(f.texto()).not.toContain('Cantidades a corregir.');
    expect(f.boton('Crear orden con las seleccionadas')!.disabled).toBe(false);
  });

  it('crea la orden con las variantes seleccionadas y sus cantidades, por el estado de la navegación', async () => {
    const f = await crear('/compras/ordenes/sugerencias?proveedorId=4');
    await f.responderProveedores();
    await f.responderSugerencias(4);
    const navegar = vi.spyOn(f.router, 'navigate');

    await f.escribirCantidad(0, '40');
    f.casilla('Copa de champagne · Transparente · 220 ml').click();
    await esperar();
    expect(f.texto()).toContain('1 seleccionado');

    f.boton('Crear orden con las seleccionadas')!.click();
    await esperar();
    const [ruta, extras] = navegar.mock.calls.at(-1)!;
    expect(ruta).toEqual(['/compras/ordenes/nueva']);
    const precarga = (extras?.state as Record<string, PrecargaOrden>)[CLAVE_PRECARGA];
    expect(precarga).toEqual({
      proveedor: {
        id: 4,
        razonSocial: 'Cristalería del Sur S.A.',
        cuit: '30500529446',
        plazoEntregaDias: 7,
      },
      lineas: [
        {
          variante: expect.objectContaining({ varianteId: 10, tipo: 'BIEN', costoVigente: 4950 }),
          cantidad: 40,
        },
      ],
    });
    // Los datos no viajan en la URL
    expect(extras?.queryParams).toBeUndefined();
    expect(f.router.url).toBe('/compras/ordenes/nueva');
  });

  it('sin permiso sobre los proveedores muestra la sugerencia sin ofrecer la orden', async () => {
    const f = await crear('/compras/ordenes/sugerencias?proveedorId=4', ['compras:gestionar']);
    await f.responderProveedores();
    await f.responderSugerencias(4);
    expect(f.texto()).toContain('Copa de vino · Ámbar · 350 ml');
    expect(f.boton('Crear orden con las seleccionadas')).toBeUndefined();
    expect(f.raiz().querySelector('input[type="checkbox"]')).toBeNull();
  });
});
