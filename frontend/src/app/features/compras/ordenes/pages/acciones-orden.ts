import { Injectable, inject } from '@angular/core';
import { Observable, filter, switchMap } from 'rxjs';
import { DialogoService } from '@shared/ui';
import { CerrarConFaltante, DatosCierre } from '../components/cerrar-con-faltante';
import { OrdenCompraDetalleDto } from '../data-access/models/orden-compra.dto';
import { OrdenesCompraApi } from '../data-access/ordenes-compra.api';
import { cierreDeOracion } from '../data-access/orden-compra';

/** Datos de la orden que nombran las confirmaciones. */
export interface OrdenNombrada {
  id: number;
  numeroOrden: string;
  proveedor: string;
}

/**
 * Acciones de negocio de una orden, compartidas por el listado y la ficha: piden la confirmación o el motivo y llaman a
 * la API. Emiten la orden actualizada; si la persona desiste, no emiten. Los errores de la API siguen hacia la página,
 * que los muestra en su panel.
 */
@Injectable({ providedIn: 'root' })
export class AccionesOrdenCompra {
  private readonly api = inject(OrdenesCompraApi);
  private readonly dialogo = inject(DialogoService);

  /** Cancela una orden enviada sin remitos ni facturas. */
  cancelar(orden: OrdenNombrada): Observable<OrdenCompraDetalleDto> {
    return this.dialogo
      .confirmar({
        titulo: 'Cancelar orden de compra',
        mensaje:
          `Se cancelará la orden ${orden.numeroOrden}, de ${cierreDeOracion(orden.proveedor)} Una orden cancelada no admite ` +
          'remitos ni facturas, y la acción no puede deshacerse.',
        accion: 'Cancelar orden',
        cancelar: 'Volver',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.cancelar(orden.id)),
      );
  }

  /** Cierra con faltante una orden parcialmente recibida, con el motivo que se informa (RNS-OC-07). */
  cerrarConFaltante(orden: OrdenNombrada): Observable<OrdenCompraDetalleDto> {
    return this.dialogo
      .abrirDrawer<CerrarConFaltante, DatosCierre, string>(CerrarConFaltante, {
        data: { numeroOrden: orden.numeroOrden, proveedor: orden.proveedor },
        etiqueta: `Cerrar con faltante la orden ${orden.numeroOrden}`,
      })
      .closed.pipe(
        filter((motivo): motivo is string => !!motivo),
        switchMap((motivo) => this.api.cerrarConFaltante(orden.id, { motivo })),
      );
  }
}
