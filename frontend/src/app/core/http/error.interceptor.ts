import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, from, switchMap, throwError } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { ApiError } from './api-error';

/**
 * Error de una solicitud que pidió un archivo (`responseType: 'blob'`): el cuerpo JSON del error llega como `Blob`. Se
 * lee para que el error tenga la misma forma que en el resto de las solicitudes. Si no es JSON, queda como está.
 */
async function conCuerpoLeido(error: HttpErrorResponse): Promise<HttpErrorResponse> {
  if (!(error.error instanceof Blob)) return error;
  try {
    const cuerpo: unknown = JSON.parse(await error.error.text());
    return new HttpErrorResponse({
      error: cuerpo,
      headers: error.headers,
      status: error.status,
      statusText: error.statusText,
      url: error.url ?? undefined,
    });
  } catch {
    return error;
  }
}

/**
 * Convierte toda respuesta fallida en `ApiError` y resuelve los casos transversales (arquitectura-frontend.md,
 * secciones 5.6 y 5.7):
 * - 401 `SESION_INVALIDA` con una sesión cargada (sesión vencida durante el uso): limpia la sesión y lleva al login
 *   conservando la ruta.
 * - 403: lleva a `/sin-permiso`.
 * El resto de los errores sigue hacia quien hizo la solicitud, que los muestra en su panel o debajo del campo.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const auth = inject(AuthStore);

  const tratar = (error: HttpErrorResponse): Observable<never> => {
    const apiError = ApiError.desde(error);
    if (apiError.code === 'SESION_INVALIDA' && auth.autenticado()) {
      auth.limpiar();
      void router.navigate(['/login'], { queryParams: { volver: router.url } });
    } else if (apiError.status === 403) {
      void router.navigate(['/sin-permiso']);
    }
    return throwError(() => apiError);
  };

  return next(req).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) return throwError(() => error);
      // Solo el cuerpo de un archivo se lee de forma asíncrona: el resto de los errores se trata en el momento
      return error.error instanceof Blob
        ? from(conCuerpoLeido(error)).pipe(switchMap(tratar))
        : tratar(error);
    }),
  );
};
