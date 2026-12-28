import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { cobradoDeCuota } from '../ventas/cuota.entity';
import { EstadoFacturacion, EstadoVenta, type Venta } from '../ventas/venta.entity';
import { Comprobante, TipoAutorizacion, TipoComprobante } from './comprobante.entity';
import { ERRORES } from './comprobantes.errors';
import { FormaReintegro, type NotaCredito } from './nota-credito.entity';

/** Por qué una venta no admite una nota de crédito parcial. */
export enum MotivoSinNota {
  VENTA_NO_ADMITE = 'VENTA_NO_ADMITE',
  SIN_FACTURA = 'SIN_FACTURA',
  FACTURA_PENDIENTE = 'FACTURA_PENDIENTE',
  SIN_SALDO = 'SIN_SALDO',
}

/** Error con el que responde la emisión de una nota que la venta no admite. */
export const ERROR_SIN_NOTA = {
  [MotivoSinNota.VENTA_NO_ADMITE]: ERRORES.NOTA_VENTA_NO_ADMITE,
  [MotivoSinNota.SIN_FACTURA]: ERRORES.NOTA_SIN_FACTURA,
  [MotivoSinNota.FACTURA_PENDIENTE]: ERRORES.NOTA_FACTURA_PENDIENTE,
  [MotivoSinNota.SIN_SALDO]: ERRORES.SIN_SALDO,
} as const;

/** Estados de una venta que admite notas de crédito parciales: cobrada o registrada, y sin cancelar. */
const ESTADOS_CON_NOTA: readonly EstadoVenta[] = [
  EstadoVenta.COMPLETADA,
  EstadoVenta.ENTREGADA,
  EstadoVenta.DEVOLUCION_PARCIAL,
  EstadoVenta.DEVOLUCION_TOTAL,
];

/** Comprobante que acredita una nota de la venta: su factura o, sin ella, su ticket (RNS-CMP-02). */
export function comprobanteOriginalDe(comprobantes: readonly Comprobante[]): Comprobante | null {
  return (
    comprobantes.find((c) => c.tipo === TipoComprobante.FACTURA) ??
    comprobantes.find((c) => c.tipo === TipoComprobante.TICKET) ??
    null
  );
}

/** Notas de crédito de un comprobante original. */
export function notasDe(original: Comprobante, comprobantes: readonly Comprobante[]): Comprobante[] {
  return comprobantes.filter(
    (c) => c.tipo === TipoComprobante.NOTA_CREDITO && c.comprobanteOriginal?.id === original.id,
  );
}

/** Lo que resta acreditar de un comprobante original, en centavos. */
export function saldoDe(original: Comprobante, comprobantes: readonly Comprobante[]): number {
  return original.importeTotal - notasDe(original, comprobantes).reduce((total, nota) => total + nota.importeTotal, 0);
}

/**
 * Por qué la venta no admite una nota de crédito parcial, o `null` si la admite (decisiones de implementación,
 * COMPROBANTE). Requiere sus comprobantes cargados.
 */
export function motivoSinNota(venta: Venta): MotivoSinNota | null {
  if (!ESTADOS_CON_NOTA.includes(venta.estado)) return MotivoSinNota.VENTA_NO_ADMITE;
  const comprobantes = venta.comprobantes.getItems();
  const original = comprobanteOriginalDe(comprobantes);
  if (!original) return MotivoSinNota.VENTA_NO_ADMITE;
  // Una venta que debe facturarse se factura antes: la nota acredita la factura y no un comprobante interno
  if (venta.estadoFacturacion === EstadoFacturacion.PENDIENTE_FACTURACION) return MotivoSinNota.SIN_FACTURA;
  if (original.tipoAutorizacion === TipoAutorizacion.SIN_AUTORIZACION) return MotivoSinNota.FACTURA_PENDIENTE;
  return saldoDe(original, comprobantes) > 0 ? null : MotivoSinNota.SIN_SALDO;
}


/** Referencia y saldo del cobro que hizo el procesador de pagos, o `null` si la venta no se cobró por él. */
export function cobroDelProcesador(
  venta: Venta,
  notas: readonly NotaCredito[],
): { referencia: string; disponible: number } | null {
  const cuota = venta.cuotas.getItems().find((c) => c.referenciaPagoExterna && c.fechaPago);
  if (!cuota?.referenciaPagoExterna) return null;
  const reintegrado = notas
    .filter((nota) => nota.formaReintegro === FormaReintegro.REINTEGRO_PROCESADOR && nota.fechaReintegro)
    .reduce((total, nota) => total + nota.importeReintegro, 0);
  return { referencia: cuota.referenciaPagoExterna, disponible: cobradoDeCuota(cuota) - reintegrado };
}

/** Formas en que se devuelve el importe al cliente, según cómo se cobró la venta. La primera es la que se propone. */
export function formasDeReintegro(venta: Venta): FormaReintegro[] {
  // La compra de la tienda online la cobró Tiendanube, que es donde se reintegra
  if (venta.canal.nombre === NombreCanalVenta.ECOMMERCE_PROPIO) return [FormaReintegro.TIENDA_ONLINE];
  const directas = [FormaReintegro.DINERO_EFECTIVO, FormaReintegro.TRANSFERENCIA_BANCARIA];
  return cobroDelProcesador(venta, []) ? [FormaReintegro.REINTEGRO_PROCESADOR, ...directas] : directas;
}
