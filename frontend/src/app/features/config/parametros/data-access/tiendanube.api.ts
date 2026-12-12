import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Respuesta } from '@shared/data-access/api.types';
import {
  AplicacionTiendanubeDto,
  ConexionTiendanubeDto,
  ImportacionCategoriasDto,
} from './models/tiendanube.dto';

const RECURSO = 'tiendanube';

/** Llamadas HTTP de la conexión con la tienda online en Tiendanube (`/api/tiendanube`). */
@Injectable({ providedIn: 'root' })
export class TiendanubeApi {
  private readonly http = inject(HttpClient);

  /** Solicitud del estado de la conexión, para `httpResource<Respuesta<ConexionTiendanubeDto>>`. */
  readonly conexionUrl = `${RECURSO}/conexion`;

  guardarAplicacion(dto: AplicacionTiendanubeDto): Observable<ConexionTiendanubeDto> {
    return this.http
      .put<Respuesta<ConexionTiendanubeDto>>(`${RECURSO}/aplicacion`, dto)
      .pipe(map((r) => r.datos));
  }

  /** Dirección de Tiendanube donde se autoriza la aplicación. */
  iniciarVinculacion(): Observable<string> {
    return this.http
      .post<Respuesta<{ direccion: string }>>(`${RECURSO}/conexion/vincular`, null)
      .pipe(map((r) => r.datos.direccion));
  }

  desvincular(): Observable<ConexionTiendanubeDto> {
    return this.http
      .delete<Respuesta<ConexionTiendanubeDto>>(`${RECURSO}/conexion`)
      .pipe(map((r) => r.datos));
  }

  importarCategorias(): Observable<ImportacionCategoriasDto> {
    return this.http
      .post<Respuesta<ImportacionCategoriasDto>>(`${RECURSO}/categorias/importar`, null)
      .pipe(map((r) => r.datos));
  }
}
