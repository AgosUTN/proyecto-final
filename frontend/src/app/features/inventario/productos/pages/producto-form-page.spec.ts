import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { ProductoDetalleDto } from '../data-access/models/producto-detalle.dto';
import ProductoFormPage from './producto-form-page';

@Component({ template: '' })
class Vacio {}

/** Responde la consulta de las tolerancias generales, si la página la hizo. */
async function responderGenerales(backend: HttpTestingController) {
  await esperar();
  for (const req of backend.match('tolerancias-compra')) req.flush({ datos: GENERALES });
  await esperar();
  // Un bien guardado consulta además su publicación en la tienda online
  for (const req of backend.match((r) => r.url.startsWith('tiendanube/productos/')))
    req.flush({
      datos: {
        ...SIN_AGREGAR,
        productoId: Number(req.request.url.split('/').pop()),
      },
    });
  await esperar();
}

/** Publicación de un producto que no está agregado a la integración con Tiendanube. */
const SIN_AGREGAR = {
  productoId: 1,
  estado: null,
  pendiente: false,
  precioTienda: null,
  idExterno: null,
  url: null,
  ultimoError: null,
  fechaSincronizacion: null,
  fechaAgregado: null,
  avisos: [],
};

/** Opción de un menú abierto, que el CDK muestra fuera de la página. */
const opcionDeMenu = (texto: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones .lista-flotante__opcion')].find(
    (b) => b.textContent?.includes(texto),
  );

/** Deja correr la navegación y los efectos sin esperar las solicitudes pendientes. */
const esperar = () => new Promise((r) => setTimeout(r, 0));

const PRODUCTO: ProductoDetalleDto = {
  id: 1,
  tipo: 'BIEN',
  nombre: 'Copa de vino cristal',
  codigoInterno: 'CRI-0142',
  categoria: 'Copas',
  cantidadVariantes: 2,
  precio: 15900,
  precioProximo: null,
  fotoPrincipal: null,
  stockDisponible: 12,
  stockMinimo: 5,
  activo: false,
  descripcion: 'Copa de cristal para vino tinto.',
  categoriaId: 2,
  proveedores: [{ id: 7, razonSocial: 'Cristalería Rigolleau S.A.' }],
  pesoUnitario: null,
  tamanioPorCapacidad: true,
  usaToleranciaBase: true,
  toleranciaPrecioPorcentaje: null,
  toleranciaCantidadPorcentaje: null,
  precioVigente: { valor: 15900, desde: '2026-11-30T12:00:00.000Z' },
  costoVigente: { valor: 8000, desde: '2026-11-30T12:00:00.000Z' },
  variantes: [
    {
      id: 1,
      codigoSku: 'CRI-0142-TRA-180',
      color: 'Transparente',
      material: null,
      tamanio: '180 ml',
      esPrincipal: true,
      altoCm: null,
      anchoCm: null,
      largoCm: null,
      activo: false,
      stockDisponible: 0,
      fotos: [],
    },
    {
      id: 3,
      codigoSku: 'CRI-0142-ROJ-180',
      color: 'Rojo',
      material: null,
      tamanio: '180 ml',
      esPrincipal: false,
      altoCm: null,
      anchoCm: null,
      largoCm: null,
      activo: false,
      stockDisponible: 12,
      fotos: [],
    },
  ],
  fechaCreacion: '2026-11-30T12:00:00.000Z',
};

/** Servicio: una sola variante sin atributos, sin stock ni precio de venta. */
const SERVICIO: ProductoDetalleDto = {
  ...PRODUCTO,
  id: 2,
  tipo: 'SERVICIO',
  nombre: 'Flete a sucursal',
  codigoInterno: 'FLETE',
  cantidadVariantes: 1,
  precio: null,
  stockDisponible: 0,
  stockMinimo: 0,
  tamanioPorCapacidad: false,
  usaToleranciaBase: false,
  toleranciaPrecioPorcentaje: 3,
  toleranciaCantidadPorcentaje: 0,
  precioVigente: null,
  costoVigente: { valor: 12000, desde: '2026-11-30T12:00:00.000Z' },
  variantes: [
    {
      ...PRODUCTO.variantes[0],
      id: 5,
      codigoSku: 'FLETE',
      color: null,
      tamanio: null,
    },
  ],
};

const GENERALES = {
  toleranciaPrecioPorcentaje: 2,
  toleranciaCantidadPorcentaje: 5,
  toleranciaTotalPorcentaje: 1,
  fechaUltimaModificacion: '2026-12-01T12:00:00.000Z',
};

/** Crea la página; en teléfono (debajo de 640 px) las secciones van en pestañas y en escritorio se ven todas. */
async function crear(
  permisos: Permiso[],
  url = '/inventario/productos/1',
  telefono = false,
  producto: ProductoDetalleDto = PRODUCTO,
) {
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: telefono, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'inventario/productos', component: Vacio },
          { path: 'inventario/productos/nuevo', component: ProductoFormPage },
          {
            path: 'inventario/productos/:id/ver',
            component: ProductoFormPage,
            data: { modo: 'lectura' },
          },
          { path: 'inventario/productos/:id', component: ProductoFormPage },
          { path: 'inventario/stock/movimientos', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const id = /\/(\d+)(\/ver)?$/.exec(url)?.[1];
  if (id) backend.expectOne(`productos/${id}`).flush({ datos: producto });
  // Antes de esperar la estabilidad: una consulta pendiente la demora
  await responderGenerales(backend);
  await harness.fixture.whenStable();

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const enlacesMovimientos = () =>
    [...raiz.querySelectorAll('a[aria-label^="Ver los movimientos"]')].map((a) =>
      a.getAttribute('href'),
    );
  const stocks = () =>
    [...raiz.querySelectorAll('.variantes__stock .num')].map((e) => e.textContent?.trim());
  const pestana = (textoPestana: string) =>
    [...raiz.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((p) =>
      p.textContent?.includes(textoPestana),
    )!;
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  };
  const boton = (textoBoton: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === textoBoton);

  const control = (nombre: string) =>
    raiz.querySelector(`[formControlName="${nombre}"]`) as HTMLInputElement | null;
  const escribir = (nombre: string, valor: string) => {
    const campo = control(nombre)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const componente = () => harness.routeDebugElement!.componentInstance as ProductoFormPage;
  /** Valor de un campo de solo lectura (`valorLectura` de app-campo), por su etiqueta. */
  const lectura = (etiqueta: string) =>
    [...raiz.querySelectorAll('app-campo')]
      .find((c) => c.querySelector('.campo__etiqueta')?.textContent?.trim().startsWith(etiqueta))
      ?.querySelector('.input--lectura')
      ?.textContent?.trim();

  return {
    harness,
    backend,
    raiz,
    texto,
    enlacesMovimientos,
    stocks,
    pestana,
    enviar,
    boton,
    control,
    escribir,
    componente,
    lectura,
  };
}

describe('Formulario de producto', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('en la edición carga el producto y muestra el stock de cada variante con el enlace a sus movimientos', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar', 'stock:leer']);
    expect(f.texto()).toContain('Editar producto');
    expect(
      (f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement).value,
    ).toBe('Copa de vino cristal');
    expect(f.stocks()).toEqual(['0', '12']);
    expect(f.enlacesMovimientos()).toEqual([
      '/inventario/stock/movimientos?varianteId=1',
      '/inventario/stock/movimientos?varianteId=3',
    ]);
  });

  it('sin stock:leer muestra el stock pero no el enlace a los movimientos', async () => {
    const f = await crear(['productos:leer', 'productos:editar']);
    expect(f.stocks()).toEqual(['0', '12']);
    expect(f.enlacesMovimientos()).toEqual([]);
  });

  it('sin productos:editar es de solo lectura: campos deshabilitados y sin guardar', async () => {
    const f = await crear(['productos:leer']);
    expect(f.raiz.querySelector('h1')?.textContent).toContain('Copa de vino cristal');
    expect(f.raiz.querySelector('form')?.classList).toContain('formulario--lectura');
    expect(f.texto()).not.toContain('Editar producto');
    expect(
      (f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement).disabled,
    ).toBe(true);
    expect(f.boton('Guardar cambios')).toBeUndefined();
    expect(f.raiz.querySelector('[aria-label^="Quitar la variante"]')).toBeNull();
    // Los proveedores quedan como chips, sin búsqueda ni cruz para quitarlos
    expect(f.raiz.querySelector('.selector-referencia__elegidos')?.textContent).toContain(
      'Cristalería Rigolleau S.A.',
    );
    expect(f.raiz.querySelector('[aria-label="Quitar Cristalería Rigolleau S.A."]')).toBeNull();
    expect(
      f.raiz.querySelector('[aria-label="Buscar en la lista completa de proveedores"]'),
    ).toBeNull();
  });

  it('en :id/ver muestra la ficha en solo lectura aunque haya permiso de edición, con «Editar producto»', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      '/inventario/productos/1/ver',
    );
    expect(f.raiz.querySelector('h1')?.textContent).toContain('Copa de vino cristal');
    expect(f.raiz.querySelector('.sello')?.textContent).toContain('Inactivo');
    expect(f.raiz.querySelector('form')?.classList).toContain('formulario--lectura');
    expect(
      (f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement).disabled,
    ).toBe(true);
    expect(f.boton('Guardar cambios')).toBeUndefined();
    expect(f.boton('Registrar precio')).toBeUndefined();
    expect(f.boton('Activar producto')).toBeUndefined();
    expect(f.texto()).toContain('$15.900');
    const acciones = [...f.raiz.querySelectorAll('.barra-acciones a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(acciones).toEqual(['Volver', 'Editar producto']);
  });

  it('en el alta no envía un formulario incompleto y marca los campos obligatorios', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      '/inventario/productos/nuevo',
    );
    expect(f.texto()).toContain('Nuevo producto');
    expect(f.stocks()).toEqual(['0']);
    expect(f.enlacesMovimientos()).toEqual([]);
    expect(f.raiz.querySelector('.variantes__fotos')?.textContent).toContain('Al guardar');

    (f.raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await f.harness.fixture.whenStable();
    expect(f.backend.match((r) => r.method === 'POST')).toHaveLength(0);
    expect(f.texto()).toContain('Campo obligatorio.');
  });

  it('en escritorio muestra todas las secciones a la vez, sin pestañas, con el resumen del stock', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    expect(f.raiz.querySelectorAll('[role="tab"]')).toHaveLength(0);
    const titulos = [...f.raiz.querySelectorAll('.bloque-formulario__titulo')].map((t) =>
      t.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(titulos).toEqual([
      'Datos generales',
      'Precio y costo',
      'Proveedores *',
      'Tolerancias de compra',
      'Variantes y stock',
    ]);
    expect(f.texto()).toContain('12 unidades disponibles; el mínimo del producto es 5.');
    expect(f.texto()).toContain('1 asignado');
    expect(f.texto()).toContain('49,7 %');
  });

  it('decisión PUBLICACION_TIENDANUBE: «Agregar a integración» agrega el producto a Tiendanube sin enviarlo', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar'],
      '/inventario/productos/1',
      false,
      {
        ...PRODUCTO,
        activo: true,
      },
    );
    expect(f.raiz.querySelector('[appPublicacionTienda]')).toBeNull();
    f.boton('Agregar a integración')!.click();
    await f.harness.fixture.whenStable();
    expect(opcionDeMenu('Tiendanube')?.textContent).toContain(
      'Tienda online: catálogo, precio y stock',
    );
    opcionDeMenu('Tiendanube')!.click();
    await esperar();
    const solicitud = f.backend.expectOne('tiendanube/publicaciones');
    expect(solicitud.request.method).toBe('POST');
    expect(solicitud.request.body).toEqual({ productoIds: [1] });
    solicitud.flush({ datos: { agregados: 1, existentes: 0, omitidos: [] } });
    await esperar();
    f.backend.expectOne('tiendanube/productos/1').flush({
      datos: { ...SIN_AGREGAR, estado: 'SIN_ENVIAR', fechaAgregado: '2026-12-12T16:30:00.000Z' },
    });
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('en Tiendanube, sin enviar');
    expect(f.backend.match((r) => r.url.endsWith('/publicar'))).toHaveLength(0);
  });

  it('un producto agregado muestra su estado en el menú y la opción de quitarlo', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar'],
      '/inventario/productos/1',
      false,
      {
        ...PRODUCTO,
        activo: true,
      },
    );
    // La página ya consultó la publicación al cargar: se reemplaza por la de un producto publicado
    const pagina = f.componente() as unknown as { publicacion: { set(v: unknown): void } };
    pagina.publicacion.set({
      datos: {
        ...SIN_AGREGAR,
        estado: 'PUBLICADO',
        fechaAgregado: '2026-12-10T15:00:00.000Z',
      },
    });
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('publicado en Tiendanube');
    f.boton('Agregar a integración')!.click();
    await f.harness.fixture.whenStable();
    expect(opcionDeMenu('Tiendanube')?.textContent).toContain('Publicado');
    expect(opcionDeMenu('Tiendanube')?.textContent).toContain('Agregado el 10/12/2026');
    expect(opcionDeMenu('Quitar de Tiendanube')).toBeDefined();
    expect(opcionDeMenu('Ver en la tienda online')).toBeDefined();
  });

  it('sin permiso de edición no ofrece «Agregar a integración»', async () => {
    const f = await crear(['productos:leer']);
    expect(f.boton('Agregar a integración')).toBeUndefined();
  });

  it('muestra la categoría y los proveedores asignados en sus selectores de referencia', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const categoria = f.raiz.querySelector(
      'app-selector-referencia[formControlName="categoriaId"] input',
    ) as HTMLInputElement;
    expect(categoria.value).toBe('Copas');
    const chips = [...f.raiz.querySelectorAll('.selector-referencia__elegidos .chip')].map((c) =>
      c.textContent?.trim(),
    );
    expect(chips).toEqual(['Cristalería Rigolleau S.A.']);
    expect(f.raiz.querySelector('[aria-label="Quitar Cristalería Rigolleau S.A."]')).not.toBeNull();
    expect(
      f.raiz.querySelector('[aria-label="Buscar en la lista completa de proveedores"]'),
    ).not.toBeNull();
  });

  it('en teléfono organiza el formulario en pestañas con la cantidad de variantes', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      undefined,
      true,
    );
    const pestanas = [...f.raiz.querySelectorAll('[role="tab"]')].map((p) =>
      p.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(pestanas).toEqual([
      'Datos generales',
      'Precio y proveedores',
      'Tolerancias',
      'Variantes 2',
    ]);
    expect(f.texto()).toContain('Copa de vino cristal · código CRI-0142');
  });

  it('al guardar el alta incompleta vuelve a Datos generales y enfoca el primer campo con error', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      '/inventario/productos/nuevo',
      true,
    );
    f.pestana('Variantes').click();
    await f.harness.fixture.whenStable();
    expect(f.pestana('Variantes').getAttribute('aria-selected')).toBe('true');

    await f.enviar();
    expect(f.pestana('Datos generales').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(f.raiz.querySelector('input[formControlName="nombre"]'));
    expect(f.pestana('Datos generales').textContent).toContain('campos con error');
    expect(f.pestana('Precio y proveedores').textContent).toContain('campos con error');
  });

  it('un error en las medidas de una variante lleva a Variantes sin enviar el formulario', async () => {
    const f = await crear(
      ['productos:leer', 'productos:editar', 'precios:editar'],
      undefined,
      true,
    );
    const alto = f.raiz.querySelector('input[formControlName="altoCm"]') as HTMLInputElement;
    alto.value = '0';
    alto.dispatchEvent(new Event('input'));
    await f.enviar();

    expect(f.backend.match((r) => r.method === 'PUT')).toHaveLength(0);
    const activa = f.raiz.querySelector('[role="tab"][aria-selected="true"]')!;
    expect(activa.textContent).toContain('Variantes');
    expect(activa.textContent).toContain('1 campo con error');
    expect(document.activeElement).toBe(alto);
    expect(f.texto()).toContain('1 campo requiere corrección en Variantes.');
  });

  it('en escritorio enfoca el campo con error sin cambiar de sección', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const largo = f.raiz.querySelectorAll<HTMLInputElement>('input[formControlName="largoCm"]')[1];
    largo.value = '1.234';
    largo.dispatchEvent(new Event('input'));
    await f.enviar();

    expect(f.backend.match((r) => r.method === 'PUT')).toHaveLength(0);
    expect(document.activeElement).toBe(largo);
    expect(f.texto()).toContain('Hasta dos decimales.');
  });

  it('abre las fotos de una variante en un drawer', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const fotos = f.raiz.querySelector<HTMLButtonElement>('button.miniaturas')!;
    expect(fotos.getAttribute('aria-label')).toBe('Fotos de CRI-0142-TRA-180, sin fotos');
    fotos.click();
    await f.harness.fixture.whenStable();

    const drawer = document.querySelector('app-fotos-drawer') as HTMLElement;
    expect(drawer.textContent).toContain('Fotos de la variante');
    expect(drawer.textContent).toContain('Transparente · 180 ml · Variante principal');
    expect(drawer.textContent).toContain('La variante principal necesita al menos una');
    [...drawer.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Cerrar')!.click();
    await f.harness.fixture.whenStable();
  });

  it('al guardar cambios envía el formulario completo con los ids de las variantes', async () => {
    const f = await crear(['productos:leer', 'productos:editar', 'precios:editar']);
    const nombre = f.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement;
    nombre.value = 'Copa de vino cristal tallada';
    nombre.dispatchEvent(new Event('input'));
    (f.raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await esperar();

    const pedido = f.backend.expectOne((r) => r.method === 'PUT' && r.url === 'productos/1');
    expect(pedido.request.body).toMatchObject({
      nombre: 'Copa de vino cristal tallada',
      categoriaId: 2,
      proveedorIds: [7],
      variantes: [expect.objectContaining({ id: 1 }), expect.objectContaining({ id: 3 })],
    });
    pedido.flush({ datos: { ...PRODUCTO, nombre: 'Copa de vino cristal tallada' } });
    await esperar();
  });

  describe('tipo de producto', () => {
    const EDITOR: Permiso[] = ['productos:leer', 'productos:editar', 'precios:editar'];

    /** Elige una opción del segmentado de tipo del alta. */
    async function elegirTipo(f: Awaited<ReturnType<typeof crear>>, etiqueta: string) {
      const opcion = [...f.raiz.querySelectorAll<HTMLButtonElement>('.segmentado__opcion')].find(
        (b) => b.textContent?.trim() === etiqueta,
      )!;
      opcion.click();
      await responderGenerales(f.backend);
      await f.harness.fixture.whenStable();
    }

    const botonDelDialogo = (texto: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('.cdk-overlay-container button')].find(
        (b) => b.textContent?.trim() === texto,
      );

    it('el alta de un servicio oculta los datos de stock, precio y variantes y envía su DTO', async () => {
      const f = await crear(EDITOR, '/inventario/productos/nuevo');
      const opciones = [...f.raiz.querySelectorAll('.segmentado__opcion')];
      expect(opciones.map((o) => o.textContent?.trim())).toEqual(['Bien', 'Servicio']);
      expect(opciones[0].getAttribute('aria-pressed')).toBe('true');

      await elegirTipo(f, 'Servicio');
      for (const campo of ['color', 'material', 'tamanio', 'altoCm', 'pesoUnitario', 'precio']) {
        expect(f.control(campo)).toBeNull();
      }
      expect(f.control('tamanioPorCapacidad')).toBeNull();
      expect(f.boton('Agregar variante')).toBeUndefined();
      expect(f.lectura('Stock mínimo')).toBe('0');
      expect(f.lectura('Tolerancia de cantidad')).toBe('0 %');
      expect(f.texto()).toContain('No genera stock');
      expect(f.texto()).not.toContain('Margen');
      expect(f.raiz.querySelectorAll('.variantes__fila')).toHaveLength(1);

      f.escribir('nombre', 'Flete a sucursal');
      f.escribir('codigoInterno', 'FLETE');
      f.escribir('descripcion', 'Traslado de mercadería a la sucursal.');
      f.componente()['form'].patchValue({ categoriaId: 2, proveedorIds: [7], costo: 12000 });
      await f.enviar();

      const pedido = f.backend.expectOne((r) => r.method === 'POST' && r.url === 'productos');
      expect(pedido.request.body).toEqual({
        tipo: 'SERVICIO',
        nombre: 'Flete a sucursal',
        descripcion: 'Traslado de mercadería a la sucursal.',
        categoriaId: 2,
        proveedorIds: [7],
        usaToleranciaBase: true,
        toleranciaPrecioPorcentaje: null,
        codigoInterno: 'FLETE',
        costo: 12000,
      });
      pedido.flush({ datos: SERVICIO });
      await esperar();
    });

    it('al pasar a servicio con variantes adicionales o un precio pide confirmar el descarte', async () => {
      const f = await crear(EDITOR, '/inventario/productos/nuevo');
      f.boton('Agregar variante')!.click();
      f.componente()['form'].patchValue({ precio: 15900 });
      await f.harness.fixture.whenStable();

      await elegirTipo(f, 'Servicio');
      const dialogo = document.querySelector('.cdk-overlay-container')!;
      expect(dialogo.textContent).toContain(
        'Se descartarán la variante adicional y el precio de venta.',
      );
      botonDelDialogo('Cancelar')!.click();
      await f.harness.fixture.whenStable();
      expect(f.raiz.querySelectorAll('.variantes__fila')).toHaveLength(2);
      expect(f.control('precio')).not.toBeNull();
      expect(
        f.raiz.querySelector('.segmentado__opcion[aria-pressed="true"]')?.textContent,
      ).toContain('Bien');

      await elegirTipo(f, 'Servicio');
      botonDelDialogo('Cambiar a servicio')!.click();
      await f.harness.fixture.whenStable();
      await responderGenerales(f.backend);
      expect(f.raiz.querySelectorAll('.variantes__fila')).toHaveLength(1);
      expect(f.control('precio')).toBeNull();
      expect(f.componente()['form'].controls.precio.value).toBeNull();
    });

    it('en la edición muestra el tipo como dato, sin poder cambiarlo, y un servicio solo registra costos', async () => {
      const f = await crear(EDITOR, '/inventario/productos/2', false, SERVICIO);
      expect(f.raiz.querySelector('app-segmentado')).toBeNull();
      const tipo = [...f.raiz.querySelectorAll('app-campo')].find(
        (c) => c.querySelector('.campo__etiqueta')?.textContent?.trim() === 'Tipo',
      );
      const control = tipo?.querySelector('input') as HTMLInputElement;
      expect(control.value).toBe('Servicio');
      expect(control.disabled).toBe(true);

      expect(f.boton('Registrar precio')).toBeUndefined();
      expect(f.boton('Registrar costo')).toBeDefined();
      // Un servicio se activa sin fotos
      expect(f.boton('Activar producto')?.disabled).toBe(false);
      expect(f.texto()).toContain('servicio · costo vigente $12.000 · no genera stock');

      await f.enviar();
      const pedido = f.backend.expectOne((r) => r.method === 'PUT' && r.url === 'productos/2');
      expect(pedido.request.body).toMatchObject({
        stockMinimo: 0,
        pesoUnitario: null,
        tamanioPorCapacidad: false,
        usaToleranciaBase: false,
        toleranciaPrecioPorcentaje: 3,
        toleranciaCantidadPorcentaje: null,
        variantes: [
          {
            id: 5,
            color: null,
            material: null,
            tamanio: null,
            altoCm: null,
            anchoCm: null,
            largoCm: null,
          },
        ],
      });
      expect(pedido.request.body).not.toHaveProperty('tipo');
      pedido.flush({ datos: SERVICIO });
      await esperar();
    });
  });

  describe('tolerancias de compra', () => {
    const EDITOR: Permiso[] = ['productos:leer', 'productos:editar', 'precios:editar'];

    it('con las tolerancias generales muestra sus valores en solo lectura', async () => {
      const f = await crear(EDITOR);
      expect(f.control('usaToleranciaBase')?.checked).toBe(true);
      expect(f.lectura('Tolerancia de precio')).toBe('2 %');
      expect(f.lectura('Tolerancia de cantidad')).toBe('5 %');
      expect(f.texto()).toContain('Rigen las tolerancias generales, definidas en Parámetros.');
    });

    it('sin permiso para consultarlas explica que rigen las generales sin mostrar sus valores', async () => {
      const f = await crear(['stock:leer'], '/inventario/productos/1/ver');
      expect(f.backend.match('tolerancias-compra')).toHaveLength(0);
      expect(f.lectura('Tolerancia de precio')).toBe('Generales');
      expect(f.lectura('Tolerancia de cantidad')).toBe('Generales');
    });

    it('las tolerancias propias son obligatorias, de 0 a 100 y con hasta dos decimales', async () => {
      const f = await crear(EDITOR);
      f.control('usaToleranciaBase')!.click();
      await esperar();
      await f.harness.fixture.whenStable();
      expect(f.lectura('Tolerancia de precio')).toBeUndefined();

      await f.enviar();
      expect(f.backend.match((r) => r.method === 'PUT')).toHaveLength(0);
      expect(f.texto()).toContain('2 campos requieren corrección en Tolerancias.');

      f.escribir('toleranciaPrecioPorcentaje', '150');
      f.escribir('toleranciaCantidadPorcentaje', '1.234');
      await f.harness.fixture.whenStable();
      expect(f.texto()).toContain('El valor máximo es 100.');
      expect(f.texto()).toContain('Hasta dos decimales.');

      f.escribir('toleranciaPrecioPorcentaje', '2.5');
      f.escribir('toleranciaCantidadPorcentaje', '3');
      await f.enviar();
      const pedido = f.backend.expectOne((r) => r.method === 'PUT' && r.url === 'productos/1');
      expect(pedido.request.body).toMatchObject({
        usaToleranciaBase: false,
        toleranciaPrecioPorcentaje: 2.5,
        toleranciaCantidadPorcentaje: 3,
      });
      pedido.flush({ datos: PRODUCTO });
      await esperar();
    });

    it('en la ficha muestra el tipo y las tolerancias que rigen', async () => {
      const generales = await crear(['productos:leer'], '/inventario/productos/1/ver');
      expect(generales.lectura('Tolerancia de precio')).toBe('Generales: 2 %');
      expect(generales.lectura('Tolerancia de cantidad')).toBe('Generales: 5 %');
      expect(generales.control('usaToleranciaBase')).toBeNull();
      const tipo = [...generales.raiz.querySelectorAll('app-campo')].find(
        (c) => c.querySelector('.campo__etiqueta')?.textContent?.trim() === 'Tipo',
      );
      expect((tipo?.querySelector('input') as HTMLInputElement).value).toBe('Bien');
      TestBed.inject(HttpTestingController).verify();
      TestBed.resetTestingModule();

      const propias = await crear(
        ['productos:leer'],
        '/inventario/productos/2/ver',
        false,
        SERVICIO,
      );
      expect(propias.lectura('Tolerancia de precio')).toBe('3 %');
      expect(propias.lectura('Tolerancia de cantidad')).toBe('0 %');
    });
  });
});
