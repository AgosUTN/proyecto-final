import { z } from 'zod';
import { comprobanteReferenciaDto } from '../comprobantes-proveedor/comprobante-referencia';
import { MetodoPagoProveedor } from '../proveedores/proveedor.entity';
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

export const pagoProveedorDto = z
  .object({
    id: z.number().int(),
    fechaPago: z.iso.date(),
    /** Parte pagada con dinero. */
    montoPagado: z.number(),
    /** Parte cubierta con saldo a favor. */
    montoSaldoAFavor: z.number(),
    montoInteresMora: z.number(),
    /** Nulos, como la cuenta, si todo se cubrió con saldo a favor. */
    metodoPago: z.enum(MetodoPagoProveedor).nullable(),
    numeroComprobante: z.string().nullable(),
    numeroCuentaBancaria: z.string().nullable(),
    observaciones: z.string().nullable(),
    /** Nombre de usuario de quien registró el pago. */
    registrador: z.string(),
    fechaRegistro: z.iso.datetime(),
  })
  .meta({ id: 'PagoProveedor' });

export const moraCompromisoDto = z
  .object({
    /** Día al que se calcula. */
    fecha: z.iso.date(),
    diasAtraso: z.number().int(),
    interesMora: z.number(),
    /** Importe de la cuota más el interés. */
    total: z.number(),
  })
  .meta({ id: 'MoraDeCompromiso' });

export const vencimientosDto = z
  .object({
    /** Días de anticipación que definen qué está por vencer. */
    diasAnticipacion: z.number().int(),
    dias: z.array(
      z
        .object({
          fecha: z.iso.date(),
          /** Si el día ya pasó. */
          vencido: z.boolean(),
          /** Suma de las cuotas del día, sin el interés. */
          montoPendiente: z.number(),
          /** Suma de los intereses por mora a la fecha. */
          interesMora: z.number(),
          compromisos: z.array(compromisoPagoFilaDto),
        })
        .meta({ id: 'DiaDeVencimiento' }),
    ),
  })
  .meta({ id: 'VencimientosCompromisos' });

export const contadorVencimientosDto = z
  .object({ vencidos: z.number().int(), porVencer: z.number().int() })
  .meta({ id: 'ContadorVencimientos' });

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
    /** Métodos de pago que acepta el proveedor. */
    metodosPago: z.array(z.enum(MetodoPagoProveedor)),
    /** Saldo a favor disponible del proveedor, que puede usarse en el pago. */
    saldoAFavor: z.number(),
    /** Nulo mientras no está PAGADO. */
    pago: pagoProveedorDto.nullable(),
    historial: z.array(movimientoDeCompromisoDto),
  })
  .meta({ id: 'CompromisoPagoDetalle' });
export type PagoProveedorDto = z.infer<typeof pagoProveedorDto>;
export type MoraCompromisoDto = z.infer<typeof moraCompromisoDto>;
export type VencimientosDto = z.infer<typeof vencimientosDto>;
export type CompromisoPagoDetalleDto = z.infer<typeof compromisoPagoDetalleDto>;
