import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import {
  RestablecerContrasenaDto,
  UsuarioAltaDto,
  UsuarioEdicionDto,
} from './models/usuario-alta.dto';
import { UsuarioDetalleDto } from './models/usuario-detalle.dto';
import { UsuarioFilaDto } from './models/usuario-fila.dto';

/** Llamadas HTTP de usuarios (`/api/usuarios`). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class UsuariosApi {
  private readonly http = inject(HttpClient);
  private readonly crud = crudApi<
    UsuarioAltaDto,
    UsuarioDetalleDto,
    UsuarioEdicionDto,
    UsuarioFilaDto
  >('usuarios');

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  readonly crear = this.crud.crear;
  readonly actualizar = this.crud.actualizar;
  readonly eliminar = this.crud.eliminar;

  /** Vuelve a activar un usuario dado de baja lógica. */
  reactivar(id: number): Observable<UsuarioDetalleDto> {
    return this.http
      .post<Respuesta<UsuarioDetalleDto>>(`usuarios/${id}/reactivar`, {})
      .pipe(map((r) => r.datos));
  }

  /** Define una nueva contraseña para el usuario. */
  restablecerContrasena(id: number, dto: RestablecerContrasenaDto): Observable<UsuarioDetalleDto> {
    return this.http
      .post<Respuesta<UsuarioDetalleDto>>(`usuarios/${id}/restablecer-contrasena`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Desactiva la verificación en dos pasos del usuario (teléfono perdido o reemplazado). */
  desactivarAutenticador(id: number): Observable<UsuarioDetalleDto> {
    return this.http
      .post<Respuesta<UsuarioDetalleDto>>(`usuarios/${id}/desactivar-autenticador`, {})
      .pipe(map((r) => r.datos));
  }
}
