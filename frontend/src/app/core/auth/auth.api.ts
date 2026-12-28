import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { components } from '@core/http/generated/api';

export type UsuarioSesion = components['schemas']['UsuarioSesion'];
export type LoginDto = components['schemas']['Login'];
/** Resultado del inicio de sesión: con la verificación en dos pasos activa, falta el segundo paso. */
export type InicioSesion = components['schemas']['InicioSesion'];
/** Código del segundo paso y su origen: la aplicación de autenticador o el correo electrónico. */
export type CodigoVerificacionDto = components['schemas']['CodigoVerificacion'];
export type MetodoVerificacion = CodigoVerificacionDto['metodo'];
/** Envío de un código por correo electrónico: destino con la dirección oculta y minutos de vigencia. */
export type CodigoEnviado = components['schemas']['CodigoEnviado'];

/** Llamadas HTTP de la sesión (convenciones de la API, sección 6.2). */
@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  iniciarSesion(dto: LoginDto): Observable<InicioSesion> {
    return this.http.post<{ datos: InicioSesion }>('auth/login', dto).pipe(map((r) => r.datos));
  }

  /** Segundo paso del inicio de sesión. */
  verificarInicio(dto: CodigoVerificacionDto): Observable<UsuarioSesion> {
    return this.http
      .post<{ datos: UsuarioSesion }>('auth/login/verificar', dto)
      .pipe(map((r) => r.datos));
  }

  /** Envía por correo electrónico el código del segundo paso. */
  enviarCodigoDeInicio(): Observable<CodigoEnviado> {
    return this.http
      .post<{ datos: CodigoEnviado }>('auth/login/enviar-codigo', null)
      .pipe(map((r) => r.datos));
  }

  cerrarSesion(): Observable<void> {
    return this.http.post<void>('auth/logout', null);
  }

  sesionActual(): Observable<UsuarioSesion> {
    return this.http.get<{ datos: UsuarioSesion }>('auth/me').pipe(map((r) => r.datos));
  }
}
