import { OpcionPestana } from '@shared/ui';

export type SeccionUsuarios = 'usuarios' | 'roles';

/** Pestañas de la feature: cada una es una ruta propia, de modo que el enlace y la recarga conservan la sección. */
export const SECCIONES_USUARIOS: OpcionPestana[] = [
  { id: 'usuarios', etiqueta: 'Usuarios' },
  { id: 'roles', etiqueta: 'Roles' },
];

/** Ruta de cada pestaña. */
export const RUTA_SECCION: Record<SeccionUsuarios, string> = {
  usuarios: '/config/usuarios',
  roles: '/config/usuarios/roles',
};
