import { Injectable, inject } from '@angular/core';
import { Observable, filter, map, switchMap } from 'rxjs';
import { cierreDeOracion } from '@core/formatters/texto';
import { Descargas } from '@core/http/descargas';
import { DialogoService } from '@shared/ui';
import { ComprobantesProveedorApi } from '../data-access/comprobantes.api';
import { ComprobanteDetalleDto } from '../data-access/models/comprobante.dto';

/**
 * Acciones sobre un comprobante registrado. La anulación pide confirmación y emite el comprobante actualizado; si la
 * persona desiste, no emite. Los errores de la API siguen hacia la página, que los muestra en su panel.
 */
@Injectable({ providedIn: 'root' })
export class AccionesComprobante {
  private readonly api = inject(ComprobantesProveedorApi);
  private readonly dialogo = inject(DialogoService);
  private readonly descargas = inject(Descargas);

  descargar(comprobante: ComprobanteDetalleDto): Observable<void> {
    return this.api
      .archivo(comprobante.id)
      .pipe(map((archivo) => this.descargas.guardar(archivo, comprobante.denominacion)));
  }

  anular(comprobante: ComprobanteDetalleDto): Observable<ComprobanteDetalleDto> {
    const factura = comprobante.tipo === 'FACTURA';
    const efecto = factura
      ? 'Se eliminan sus compromisos de pago y se liberan las cantidades que tomó de la orden de compra.'
      : 'Su importe deja de formar parte del saldo a favor y se recalcula la imputación de la factura que acredita.';
    return this.dialogo
      .confirmar({
        titulo: factura ? 'Anular factura' : 'Anular nota de crédito',
        mensaje:
          `Se anulará ${comprobante.denominacion}, de ${cierreDeOracion(comprobante.proveedor)} ${efecto} ` +
          'La acción no puede deshacerse y el número no puede volver a registrarse.',
        accion: factura ? 'Anular factura' : 'Anular nota de crédito',
        peligro: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.anular(comprobante.id)),
      );
  }
}
