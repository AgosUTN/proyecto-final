import { Injectable } from '@angular/core';
import { crudApi } from '@shared/data-access/crud-api';
import {
  CondicionPagoAltaDto,
  CondicionPagoDetalleDto,
  CondicionPagoEdicionDto,
  CondicionPagoFilaDto,
} from './models/condicion-pago.dto';

/** Llamadas HTTP de condiciones de pago (`/api/condiciones-de-pago`). Alta y edición, sin baja. */
@Injectable({ providedIn: 'root' })
export class CondicionesPagoApi {
  private readonly crud = crudApi<
    CondicionPagoAltaDto,
    CondicionPagoDetalleDto,
    CondicionPagoEdicionDto,
    CondicionPagoFilaDto
  >('condiciones-de-pago');

  readonly listarUrl = this.crud.listarUrl;
  readonly obtenerUrl = this.crud.obtenerUrl;
  readonly crear = this.crud.crear;
  readonly actualizar = this.crud.actualizar;
}
