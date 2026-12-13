import { z } from 'zod';
import { comprobanteReferenciaDto } from '../comprobantes-proveedor/comprobante-referencia';
import { EstadoCompromisoPago } from './compromiso-pago.entity';
import { HechoCompromiso } from './compromisos-pago.historial';

export const compromisoPagoFilaDto = z
  .object({
    id: z.number().int(),
    /** Título a pagar: la factura y la cuota, «FA-A 0001-00001234 · 2/3». */
    identificador: z.string(),
    numeroCuota: z.number().int(),
    cantidadCuotas: z.number().int(),
    facturaId: z.number().int(),
    /** «FA-A 0001-00001234». */
    factura: z.string(),
    proveedorId: z.number().int(),
    proveedor: z.string(),
    /** Día de vencimiento (`2026-12-12`). */
    fechaVencimiento: z.iso.date(),
    montoTotal: z.number(),
    /** El importe de la cuota mientras no tiene pago; 0 después. */
    montoPendiente: z.number(),
    /** Interés por mora a la fecha, o el que se pagó si la cuota está PAGADA. */
    interesMora: z.number(),
    estado: z.enum(EstadoCompromisoPago),
    /** Sin pago y con vencimiento anterior al día de hoy. */
    vencido: z.boolean(),
    /** Sin pago y con vencimiento dentro de los días de anticipación configurados. */
    porVencer: z.boolean(),
    /** Días transcurridos desde el vencimiento de una cuota sin pago; 0 si no venció. */
    diasAtraso: z.number().int(),
  })
  .meta({ id: 'CompromisoPagoFila' });
export type CompromisoPagoFilaDto = z.infer<typeof compromisoPagoFilaDto>;

export const movimientoDeCompromisoDto = z
  .object({
    hecho: z.enum(HechoCompromiso),
    fechaHora: z.iso.datetime(),
    /** Nombre de usuario de quien lo registró. */
    usuario: z.string(),
    /** Motivo del reclamo, al abrirlo. */
    motivo: z.string().nullable(),
  })
  .meta({ id: 'MovimientoDeCompromiso' });

export const compromisoPagoDetalleDto = compromisoPagoFilaDto
  .extend({
    cuitProveedor: z.string(),
    /** Factura que originó el compromiso. */
    facturaOrigen: comprobanteReferenciaDto
      .extend({ importeTotal: z.number() })
      .meta({ id: 'FacturaDeCompromiso' }),
    /** Días desde la emisión de la factura. */
    plazoPagoDias: z.number().int(),
    /** Porcentaje anual copiado de la factura. */
    tasaInteresMoraAnual: z.number(),
    /** Solo mientras está EN_RECLAMO. */
    motivoReclamo: z.string().nullable(),
    historial: z.array(movimientoDeCompromisoDto),
  })
  .meta({ id: 'CompromisoPagoDetalle' });
export type CompromisoPagoDetalleDto = z.infer<typeof compromisoPagoDetalleDto>;
