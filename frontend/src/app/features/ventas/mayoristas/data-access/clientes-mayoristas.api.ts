import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import { ConsultaReferencia } from '@shared/ui';
import {
  ClienteMayoristaAltaDto,
  ClienteMayoristaEdicionDto,
} from './models/cliente-mayorista-alta.dto';
import { ClienteMayoristaDetalleDto } from './models/cliente-mayorista-detalle.dto';
import { ClienteMayoristaFilaDto } from './models/cliente-mayorista-fila.dto';
import { UsuarioOpcionDto } from './models/usuario-opcion.dto';

/** Llamadas HTTP de clientes mayoristas (`/api/clientes-mayoristas`). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class ClientesMayoristasApi {
  private readonly http = inject(HttpClient);
  private readonly crud = crudApi<
    ClienteMayoristaAltaDto,
    ClienteMayoristaDetalleDto,
    ClienteMayoristaEdicionDto,
    ClienteMayoristaFilaDto
  >('clientes-mayoristas');

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  readonly crear = this.crud.crear;
  readonly actualizar = this.crud.actualizar;
  readonly eliminar = this.crud.eliminar;

  /** Vuelve a activar un cliente dado de baja lógica. */
  reactivar(id: number): Observable<ClienteMayoristaDetalleDto> {
    return this.http
      .post<Respuesta<ClienteMayoristaDetalleDto>>(`clientes-mayoristas/${id}/reactivar`, {})
      .pipe(map((r) => r.datos));
  }

  /**
   * Usuarios que pueden asociarse con un cliente (activos y sin otro cliente mayorista) cuyo nombre o correo
   * electrónico coincide con el texto (selector de referencia). Requiere `usuarios:administrar`.
   */
  buscarUsuarios({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<UsuarioOpcionDto>> {
    return this.http.get<Paginado<UsuarioOpcionDto>>('clientes-mayoristas/usuarios-disponibles', {
      params: { pagina, tamanio, orden: 'nombreUsuario', q },
    });
  }
}
