import { Injectable, signal } from '@angular/core';
import { MedioPago } from '@core/estados/nombres';
import { VarianteDto, VentaDto } from './models/mostrador.dto';
import {
  LineaTicket,
  Promocion,
  agregarVariante,
  aplicarPromocion,
  indicarDescuento,
} from '@core/ventas/ticket';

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
    const lineas = agregarVariante(this._lineas(), variante);
    if (lineas === null) return false;
    this._lineas.set(lineas);
    return true;
  }

  cambiar(
    varianteId: number,
    cambios: Partial<Pick<LineaTicket, 'cantidad' | 'precioUnitario'>>,
  ): void {
    this._lineas.update((lineas) =>
      lineas.map((l) => (l.varianteId === varianteId ? { ...l, ...cambios } : l)),
    );
  }

  /** Indica el descuento de una línea, que reemplaza a su promoción. Con `null`, vuelve a regir la promoción. */
  indicarDescuento(varianteId: number, descuento: number | null): void {
    this._lineas.update((lineas) => indicarDescuento(lineas, varianteId, descuento));
  }

  /** Lleva a la línea la promoción que informó la API para esa cantidad y ese precio. */
  aplicarPromocion(
    consulta: { varianteId: number; cantidad: number; precioUnitario: number },
    promocion: Promocion | null,
  ): void {
    this._lineas.update((lineas) => aplicarPromocion(lineas, consulta, promocion));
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
