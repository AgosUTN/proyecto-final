import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import { RolAltaDto, RolEdicionDto } from './models/rol-alta.dto';
import { RolDetalleDto } from './models/rol-detalle.dto';
import { RolFilaDto } from './models/rol-fila.dto';

/** Llamadas HTTP de roles (`/api/roles`). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class RolesApi {
  private readonly http = inject(HttpClient);
  private readonly crud = crudApi<RolAltaDto, RolDetalleDto, RolEdicionDto, RolFilaDto>('roles');

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  readonly crear = this.crud.crear;
  readonly actualizar = this.crud.actualizar;
  readonly eliminar = this.crud.eliminar;

  /** Vuelve a activar un rol dado de baja lógica. */
  reactivar(id: number): Observable<RolDetalleDto> {
    return this.http
      .post<Respuesta<RolDetalleDto>>(`roles/${id}/reactivar`, {})
      .pipe(map((r) => r.datos));
  }

  /** Roles activos cuyo nombre contiene el texto, para asignar un rol a un usuario. */
  buscarActivos(texto: string): Observable<RolFilaDto[]> {
    return this.crud
      .listar({ pagina: 1, tamanio: 20, orden: 'nombre', q: texto })
      .pipe(map((pagina) => pagina.datos));
  }
}
