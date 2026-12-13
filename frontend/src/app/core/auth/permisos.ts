import { components } from '@core/http/generated/api';

/**
 * Catálogo de permisos del sistema (arquitectura-frontend.md, sección 5.6). Los componentes, los guards y el menú
 * preguntan por permisos, nunca por roles: los roles los crea el administrador y los permisos del usuario llegan en
 * `/api/auth/me`.
 *
 * Se deriva del contrato OpenAPI (sección 5.10): al agregar un permiso en el backend, alcanza con regenerar los tipos
 * (`npm run contrato`).
 */
export type Permiso = components['schemas']['UsuarioSesion']['permisos'][number];

/** Permiso que exige un ítem de menú o una ficha. Con varios, alcanza con tener uno, como en la API. */
export type PermisoExigido = Permiso | readonly Permiso[];

/** Si la sesión cumple lo que se exige: el permiso o, con varios, al menos uno. */
export function cumplePermiso(
  exigido: PermisoExigido,
  puede: (permiso: Permiso) => boolean,
): boolean {
  return typeof exigido === 'string' ? puede(exigido) : exigido.some(puede);
}
