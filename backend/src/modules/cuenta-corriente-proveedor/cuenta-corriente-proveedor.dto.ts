import { z } from 'zod';
import { comprobanteReferenciaDto } from '../comprobantes-proveedor/comprobante-referencia';
import { compromisoPagoFilaDto } from '../compromisos-pago/compromisos-pago.dto';

export enum TipoMovimientoCuenta {
  FACTURA = 'FACTURA',
  NOTA_CREDITO = 'NOTA_CREDITO',
  PAGO = 'PAGO',
}

const facturaDeCuentaDto = comprobanteReferenciaDto
  .extend({
    importeTotal: z.number(),
    /** Suma de sus cuotas sin pago. */
    montoPendiente: z.number(),
    /** Sus cuotas, en orden; vacío mientras la factura no está IMPUTADA. */
    compromisos: z.array(compromisoPagoFilaDto),
  })
  .meta({ id: 'FacturaDeCuentaCorriente' });

const movimientoDeCuentaDto = z
  .object({
    tipo: z.enum(TipoMovimientoCuenta),
    /** Día de emisión del comprobante o del pago. */
    fecha: z.iso.date(),
    /** Denominación del comprobante o, en un pago, el título que canceló. */
    descripcion: z.string(),
    /** Importe del comprobante o parte pagada con dinero. */
    importe: z.number(),
    comprobante: comprobanteReferenciaDto.nullable(),
    /** Compromiso que canceló el pago; nulo en un comprobante. */
    compromisoId: z.number().int().nullable(),
    /** Parte del pago cubierta con saldo a favor; nulo en un comprobante. */
    montoSaldoAFavor: z.number().nullable(),
    /** Interés por mora incluido en el pago; nulo en un comprobante. */
    montoInteresMora: z.number().nullable(),
  })
  .meta({ id: 'MovimientoDeCuentaCorriente' });

export const cuentaCorrienteProveedorDto = z
  .object({
    proveedorId: z.number().int(),
    proveedor: z.string(),
    cuitProveedor: z.string(),
    /** Suma de las cuotas sin pago menos el saldo a favor; negativo si el saldo a favor es mayor. */
    saldoDeudor: z.number(),
    /** Notas de crédito menos lo usado en pagos. */
    saldoAFavor: z.number(),
    /** Intereses por mora de las cuotas vencidas sin pago, a la fecha. */
    interesAcumuladoMora: z.number(),
    /** Días desde la emisión de la factura más antigua con cuotas sin pago; 0 sin deuda. */
    antiguedadDeudaDias: z.number().int(),
    /** Facturas con alguna cuota vencida sin pago. */
    cantidadComprobantesVencidos: z.number().int(),
    /** Facturas no anuladas, por emisión, con las más recientes primero. */
    facturas: z.array(facturaDeCuentaDto),
    /** Facturas, notas de crédito y pagos, con lo más reciente primero. */
    movimientos: z.array(movimientoDeCuentaDto),
  })
  .meta({ id: 'CuentaCorrienteProveedor' });
export type CuentaCorrienteProveedorDto = z.infer<typeof cuentaCorrienteProveedorDto>;
export type MovimientoDeCuentaDto = z.infer<typeof movimientoDeCuentaDto>;
