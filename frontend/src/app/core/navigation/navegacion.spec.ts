import { FeatureDef, NavItem } from './feature.types';
import { buscarEnMenu, construirMenu, normalizarBusqueda, opcionActiva } from './navegacion';

const feature = (nav: FeatureDef['nav']): FeatureDef => ({
  ruta: 'x',
  rutas: async () => [],
  nav,
});

const item = (ruta: string, etiqueta: string, grupo?: NavItem['grupo'], orden = 10): NavItem => ({
  ruta,
  etiqueta,
  grupo,
  permiso: 'stock:leer',
  orden,
});

describe('construirMenu', () => {
  it('deja primero los ítems sin grupo por su orden y después los grupos y sus ítems en orden alfabético', () => {
    const menu = construirMenu([
      feature([item('/stock', 'Stock', 'Depósito', 10)]),
      feature([item('/recepciones', 'Recepciones', 'Depósito', 40)]),
      feature([item('/ventas', 'Historial de ventas', 'Ventas')]),
      feature([item('/categorias', 'Categorías', 'Catálogo')]),
      feature([item('/mostrador', 'Mostrador', undefined, 1)]),
      feature([item('/panel', 'Inicio', undefined, 0)]),
      feature(undefined),
    ]);
    expect(menu.map((g) => g.grupo)).toEqual([null, 'Catálogo', 'Depósito', 'Ventas']);
    expect(menu[0].items.map((i) => i.etiqueta)).toEqual(['Inicio', 'Mostrador']);
    expect(menu[2].items.map((i) => i.etiqueta)).toEqual(['Recepciones', 'Stock']);
  });

  it('deja solo los ítems cuyo permiso tiene el usuario y omite los grupos vacíos', () => {
    const menu = construirMenu(
      [
        feature([item('/s', 'S', 'Depósito')]),
        feature([{ ...item('/v', 'V', 'Ventas'), permiso: 'ventas:leer' }]),
      ],
      (permiso) => permiso === 'stock:leer',
    );
    expect(menu).toEqual([{ grupo: 'Depósito', items: [expect.objectContaining({ etiqueta: 'S' })] }]);
  });

  it('con varios permisos, alcanza con tener uno', () => {
    const features = [
      feature([
        { ...item('/r', 'R', 'Depósito'), permiso: ['recepciones:registrar', 'recepciones:resolver'] },
      ]),
    ];
    expect(construirMenu(features, (p) => p === 'recepciones:resolver')).toHaveLength(1);
    expect(construirMenu(features, (p) => p === 'stock:leer')).toEqual([]);
  });
});

describe('buscarEnMenu', () => {
  const menu = construirMenu([
    feature([item('/facturacion', 'Facturación', 'Ventas')]),
    feature([item('/facturas', 'Facturas de proveedores', 'Compras')]),
    feature([item('/ordenes', 'Órdenes de compra', 'Compras')]),
    feature([item('/stock', 'Stock', 'Depósito')]),
  ]);

  it('no distingue mayúsculas ni acentos y ordena los resultados por etiqueta', () => {
    expect(buscarEnMenu(menu, 'FACT').map((r) => [r.item.etiqueta, r.grupo, r.tramo])).toEqual([
      ['Facturación', 'Ventas', [0, 4]],
      ['Facturas de proveedores', 'Compras', [0, 4]],
    ]);
    expect(buscarEnMenu(menu, 'ordenes').map((r) => r.item.etiqueta)).toEqual(['Órdenes de compra']);
    expect(buscarEnMenu(menu, 'facturacion')[0].tramo).toEqual([0, 11]);
  });

  it('incluye los ítems del grupo cuyo nombre coincide, sin tramo resaltado', () => {
    expect(buscarEnMenu(menu, 'depósito')).toEqual([
      { item: expect.objectContaining({ etiqueta: 'Stock' }), grupo: 'Depósito', tramo: null },
    ]);
  });

  it('sin texto no devuelve resultados', () => {
    expect(buscarEnMenu(menu, '   ')).toEqual([]);
  });

  it('conserva un carácter por cada carácter del texto original', () => {
    expect(normalizarBusqueda('Órdenes Pañuelo')).toBe('ordenes panuelo');
  });
});

describe('opcionActiva', () => {
  const menu = construirMenu([
    feature([item('/ventas', 'Historial de ventas', 'Ventas')]),
    feature([item('/ventas/mostrador', 'Mostrador', undefined, 1)]),
    feature([item('/inventario/stock', 'Stock', 'Depósito')]),
  ]);

  it('elige la ruta más larga que es prefijo de la URL', () => {
    expect(opcionActiva(menu, '/ventas/mostrador')?.etiqueta).toBe('Mostrador');
    expect(opcionActiva(menu, '/ventas/412')?.etiqueta).toBe('Historial de ventas');
    expect(opcionActiva(menu, '/ventas/tienda-online?estado=PAGADA')?.etiqueta).toBe(
      'Historial de ventas',
    );
    expect(opcionActiva(menu, '/inventario/stock/movimientos')?.etiqueta).toBe('Stock');
  });

  it('no confunde un prefijo de texto con un segmento de la ruta', () => {
    expect(opcionActiva(menu, '/ventasx')).toBeNull();
    expect(opcionActiva(menu, '/perfil')).toBeNull();
  });
});
