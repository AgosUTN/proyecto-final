import { Injectable, signal } from '@angular/core';
import { MedioPago } from '@core/estados/nombres';
import { VarianteDto, VentaDto } from './models/mostrador.dto';
import { LineaTicket, atributosDe } from './ticket';

export type ComprobanteElegido = 'TICKET' | 'FACTURA';

/**
 * Ticket en curso del mostrador. Vive mientras dura la sesión de la aplicación: cambiar de pantalla no lo borra.
 * Guarda también la venta que quedó pendiente de cobro, hasta que se cobra o se cancela.
 */
@Injectable({ providedIn: 'root' })
export class TicketStore {
  private readonly _lineas = signal<LineaTicket[]>([]);
  private readonly _pendiente = signal<VentaDto | null>(null);

  readonly lineas = this._lineas.asReadonly();
  /** Venta registrada cuyo cobro todavía no se confirmó o fue rechazado. */
  readonly pendiente = this._pendiente.asReadonly();
  readonly medioPago = signal<MedioPago>('EFECTIVO');
  readonly comprobante = signal<ComprobanteElegido>('TICKET');
  readonly imprimir = signal(true);

  /**
   * Agrega una unidad de la variante: suma a su línea si ya está en el ticket o crea una nueva. Devuelve `false` si el
   * producto no tiene un precio vigente y no puede venderse.
   */
  agregar(variante: VarianteDto): boolean {
    const precio = variante.precioVigente;
    if (precio === null) return false;
    this._lineas.update((lineas) => {
      if (lineas.some((l) => l.varianteId === variante.varianteId)) {
        return lineas.map((l) =>
          l.varianteId === variante.varianteId
            ? { ...l, cantidad: l.cantidad + 1, disponible: variante.disponible }
            : l,
        );
      }
      return [
        ...lineas,
        {
          varianteId: variante.varianteId,
          producto: variante.producto,
          codigoSku: variante.codigoSku,
          atributos: atributosDe(variante),
          disponible: variante.disponible,
          precioLista: precio,
          precioUnitario: precio,
          cantidad: 1,
          descuento: 0,
        },
      ];
    });
    return true;
  }

  cambiar(
    varianteId: number,
    cambios: Partial<Pick<LineaTicket, 'cantidad' | 'precioUnitario' | 'descuento'>>,
  ): void {
    this._lineas.update((lineas) =>
      lineas.map((l) => (l.varianteId === varianteId ? { ...l, ...cambios } : l)),
    );
  }

  quitar(varianteId: number): void {
    this._lineas.update((lineas) => lineas.filter((l) => l.varianteId !== varianteId));
  }

  quitarUltima(): void {
    this._lineas.update((lineas) => lineas.slice(0, -1));
  }

  /** Deja el ticket listo para la venta siguiente. Conserva la preferencia de impresión. */
  vaciar(): void {
    this._lineas.set([]);
    this.medioPago.set('EFECTIVO');
    this.comprobante.set('TICKET');
  }

  fijarPendiente(venta: VentaDto | null): void {
    this._pendiente.set(venta);
  }
}
