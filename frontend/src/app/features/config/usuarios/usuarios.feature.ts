import { FeatureDef } from '@core/navigation/feature.types';

export const usuariosFeature: FeatureDef = {
  ruta: 'config/usuarios',
  rutas: () => import('./usuarios.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/config/usuarios',
      etiqueta: 'Usuarios y roles',
      grupo: 'Configuración',
      permiso: 'usuarios:administrar',
      orden: 10,
    },
  ],
  fichas: [
    {
      clave: 'usuario',
      entidad: 'Usuario',
      permiso: 'usuarios:administrar',
      componente: () => import('./pages/usuario-form-page').then((m) => m.default),
    },
    {
      clave: 'rol',
      entidad: 'Rol',
      permiso: 'usuarios:administrar',
      componente: () => import('./pages/rol-form-page').then((m) => m.default),
      ubicacion: 'Configuración › Usuarios y roles › Roles',
    },
  ],
};
