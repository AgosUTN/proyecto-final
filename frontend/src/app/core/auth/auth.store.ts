import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthApi, CodigoEnviado, CodigoVerificacionDto, LoginDto, UsuarioSesion } from './auth.api';
import { Permiso } from './permisos';

/**
 * Sesión del usuario (arquitectura-frontend.md, sección 5.6). Se carga desde `/api/auth/me` al iniciar la aplicación;
 * los guards, el menú y la directiva `*can` la leen. Nunca se usa `localStorage`.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly api = inject(AuthApi);

  private readonly _usuario = signal<UsuarioSesion | null>(null);
  readonly usuario = this._usuario.asReadonly();
  readonly autenticado = computed(() => this._usuario() !== null);
  /** Permisos del rol del usuario, tal como llegan de `/api/auth/me`. */
  readonly permisos = computed(() => new Set<Permiso>(this._usuario()?.permisos ?? []));

  puede(permiso: Permiso): boolean {
    return this.permisos().has(permiso);
  }

  /** Carga la sesión vigente. Sin sesión válida, el usuario queda como anónimo. */
  async cargarSesion(): Promise<void> {
    try {
      this._usuario.set(await firstValueFrom(this.api.sesionActual()));
    } catch {
      this._usuario.set(null);
    }
  }

  /**
   * Vuelve a leer los permisos de la sesión en curso, por ejemplo después de modificar un rol. Si la consulta falla,
   * conserva los que tenía.
   */
  async actualizarPermisos(): Promise<void> {
    try {
      this._usuario.set(await firstValueFrom(this.api.sesionActual()));
    } catch {
      // La sesión vencida la resuelve el interceptor de errores
    }
  }

  /**
   * Inicia la sesión. Si las credenciales no son válidas, rechaza con el `ApiError` del backend. Devuelve `true` si
   * el usuario tiene activa la verificación en dos pasos: la sesión queda a la espera de `verificarInicio`.
   */
  async iniciarSesion(dto: LoginDto): Promise<boolean> {
    const inicio = await firstValueFrom(this.api.iniciarSesion(dto));
    if (inicio.usuario) this._usuario.set(inicio.usuario);
    return inicio.segundoFactor;
  }

  /** Completa el inicio de sesión con el código de la aplicación de autenticador o del correo electrónico. */
  async verificarInicio(dto: CodigoVerificacionDto): Promise<void> {
    this._usuario.set(await firstValueFrom(this.api.verificarInicio(dto)));
  }

  /** Envía al correo electrónico del usuario el código del segundo paso. */
  enviarCodigoDeInicio(): Promise<CodigoEnviado> {
    return firstValueFrom(this.api.enviarCodigoDeInicio());
  }

  async cerrarSesion(): Promise<void> {
    try {
      await firstValueFrom(this.api.cerrarSesion());
    } finally {
      this._usuario.set(null);
    }
  }

  /** Olvida la sesión sin llamar al backend (por ejemplo, ante un 401 por sesión vencida). */
  limpiar(): void {
    this._usuario.set(null);
  }
}
