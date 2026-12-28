import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import {
  AutenticadorBajaDto,
  CambioContrasenaDto,
  ClaveAutenticadorDto,
  CodigoEnviadoDto,
  PerfilDto,
} from './models/perfil.dto';

/** Llamadas HTTP de la propia cuenta (`/api/auth`, convenciones de la API, sección 6.2). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class PerfilApi {
  private readonly http = inject(HttpClient);

  readonly perfilUrl = 'auth/perfil';

  /** Envía al correo electrónico del usuario el código para cambiar la contraseña. */
  enviarCodigoDeContrasena(): Observable<CodigoEnviadoDto> {
    return this.enviar('auth/contrasena/enviar-codigo');
  }

  cambiarContrasena(dto: CambioContrasenaDto): Observable<PerfilDto> {
    return this.http.post<Respuesta<PerfilDto>>('auth/contrasena', dto).pipe(map((r) => r.datos));
  }

  /** Genera la clave de la aplicación de autenticador. No rige hasta `activarAutenticador`. */
  iniciarAutenticador(contrasena: string): Observable<ClaveAutenticadorDto> {
    return this.http
      .post<Respuesta<ClaveAutenticadorDto>>('auth/autenticador/iniciar', { contrasena })
      .pipe(map((r) => r.datos));
  }

  activarAutenticador(codigo: string): Observable<PerfilDto> {
    return this.http
      .post<Respuesta<PerfilDto>>('auth/autenticador/activar', { codigo })
      .pipe(map((r) => r.datos));
  }

  /** Envía por correo electrónico el código para desactivar la verificación sin el teléfono. */
  enviarCodigoDeAutenticador(): Observable<CodigoEnviadoDto> {
    return this.enviar('auth/autenticador/enviar-codigo');
  }

  desactivarAutenticador(dto: AutenticadorBajaDto): Observable<PerfilDto> {
    return this.http
      .post<Respuesta<PerfilDto>>('auth/autenticador/desactivar', dto)
      .pipe(map((r) => r.datos));
  }

  private enviar(ruta: string): Observable<CodigoEnviadoDto> {
    return this.http.post<Respuesta<CodigoEnviadoDto>>(ruta, null).pipe(map((r) => r.datos));
  }
}
