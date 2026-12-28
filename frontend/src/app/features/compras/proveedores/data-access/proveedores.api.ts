import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Paginado, Respuesta } from '@shared/data-access/api.types';
import { crudApi } from '@shared/data-access/crud-api';
import { paramsDeConsulta } from '@shared/data-access/page-query';
import { ConsultaReferencia } from '@shared/ui';
import { CondicionPagoOpcionDto } from './models/condicion-pago-opcion.dto';
import { ProveedorAltaDto, ProveedorEdicionDto } from './models/proveedor-alta.dto';
import { ProveedorDetalleDto } from './models/proveedor-detalle.dto';
import { ProveedorFilaDto } from './models/proveedor-fila.dto';

/** Llamadas HTTP de proveedores (`/api/proveedores`). Sin lógica de pantalla. */
@Injectable({ providedIn: 'root' })
export class ProveedoresApi {
  private readonly http = inject(HttpClient);
  private readonly crud = crudApi<
    ProveedorAltaDto,
    ProveedorDetalleDto,
    ProveedorEdicionDto,
    ProveedorFilaDto
  >('proveedores');

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  readonly crear = this.crud.crear;
  readonly actualizar = this.crud.actualizar;
  readonly eliminar = this.crud.eliminar;

  /** Vuelve a activar un proveedor dado de baja lógica. */
  reactivar(id: number): Observable<ProveedorDetalleDto> {
    return this.http
      .post<Respuesta<ProveedorDetalleDto>>(`proveedores/${id}/reactivar`, {})
      .pipe(map((r) => r.datos));
  }

  /**
   * Condiciones de pago activas que coinciden con la búsqueda, para la condición habitual (selector de referencia).
   * Requiere `compras:gestionar`.
   */
  buscarCondicionesPago({
    q,
    pagina,
    tamanio,
  }: ConsultaReferencia): Observable<Paginado<CondicionPagoOpcionDto>> {
    return this.http.get<Paginado<CondicionPagoOpcionDto>>('condiciones-de-pago', {
      params: paramsDeConsulta({ pagina, tamanio, orden: 'nombre', q }),
    });
  }
}
