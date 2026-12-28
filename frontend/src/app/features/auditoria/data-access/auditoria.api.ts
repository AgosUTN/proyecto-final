import { HttpResourceRequest } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { PageQuery, paramsDeConsulta } from '@shared/data-access/page-query';

/** Llamadas HTTP de auditoría (`/api/auditoria`). Solo lectura: los registros son inmutables (RNS-AUD-03). */
@Injectable({ providedIn: 'root' })
export class AuditoriaApi {
  /** Solicitud del listado, para `httpResource<Paginado<ObjetoAuditoriaFilaDto>>`. */
  listarUrl(consulta: PageQuery): HttpResourceRequest {
    return { url: 'auditoria', params: paramsDeConsulta(consulta) };
  }

  /** Usuarios para el filtro por autor, incluidos los inactivos. Requiere `usuarios:administrar`. */
  usuariosUrl(): HttpResourceRequest {
    return {
      url: 'usuarios',
      params: { pagina: 1, tamanio: 100, orden: 'nombreUsuario', incluirInactivos: 'true' },
    };
  }
}
