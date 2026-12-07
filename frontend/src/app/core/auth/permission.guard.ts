import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthStore } from './auth.store';
import { Permiso } from './permisos';

/**
 * Exige un permiso para entrar a la ruta. Con varios, alcanza con tener uno, como en la API. Sin el permiso, lleva a
 * `/sin-permiso`.
 */
export function permissionGuard(...permisos: Permiso[]): CanActivateFn {
  return () => {
    const auth = inject(AuthStore);
    return permisos.some((p) => auth.puede(p)) || inject(Router).createUrlTree(['/sin-permiso']);
  };
}
