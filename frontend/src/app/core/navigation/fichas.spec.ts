import { Permiso } from '@core/auth/permisos';
import { FeatureDef } from './feature.types';
import { registroDeFichas } from './fichas';

const componente = () => Promise.reject(new Error('sin cargar'));

const FEATURES: FeatureDef[] = [
  {
    ruta: 'compras/proveedores',
    rutas: () => Promise.resolve([]),
    nav: [
      {
        ruta: '/compras/proveedores',
        etiqueta: 'Proveedores',
        grupo: 'Compras',
        permiso: 'proveedores:gestionar',
        orden: 20,
      },
    ],
    fichas: [
      { clave: 'proveedor', entidad: 'Proveedor', permiso: 'proveedores:gestionar', componente },
    ],
  },
  {
    ruta: 'sistema',
    rutas: () => Promise.resolve([]),
    fichas: [{ clave: 'ejemplo', entidad: 'Ejemplo', ubicacion: 'Guía', componente }],
  },
];

describe('registroDeFichas', () => {
  it('reúne las fichas de las features con la pantalla donde se modifica cada entidad', () => {
    const registro = registroDeFichas(FEATURES, () => true);
    expect([...registro.keys()]).toEqual(['proveedor', 'ejemplo']);
    expect(registro.get('proveedor')?.ubicacion).toBe('Compras › Proveedores');
    expect(registro.get('ejemplo')?.ubicacion).toBe('Guía');
  });

  it('cada ficha queda disponible según el permiso de su entidad', () => {
    const permisos = new Set<Permiso>();
    const registro = registroDeFichas(FEATURES, (p) => permisos.has(p));
    expect(registro.get('proveedor')?.permitida()).toBe(false);
    expect(registro.get('ejemplo')?.permitida()).toBe(true);

    permisos.add('proveedores:gestionar');
    expect(registro.get('proveedor')?.permitida()).toBe(true);
  });
});
