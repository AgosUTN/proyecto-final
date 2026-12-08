import { z } from 'zod';
import { CondicionIva } from '../../shared/condicion-iva';
import { TipoDocumento } from '../../shared/tipo-documento';
import { LetraComprobante, TipoAutorizacion, TipoComprobante } from './comprobante.entity';

export const comprobanteFilaDto = z
  .object({
    id: z.number().int(),
    tipo: z.enum(TipoComprobante),
    letra: z.enum(LetraComprobante),
    puntoVenta: z.number().int(),
    numero: z.number().int(),
    /** Punto de venta y número: `00001-00000012`. */
    numeroCompleto: z.string(),
    /** Fecha y hora de emisión (ISO 8601, UTC). */
    fechaEmision: z.iso.datetime(),
    importeNeto: z.number(),
    importeExento: z.number(),
    importeIva: z.number(),
    importeTotal: z.number(),
    cuitReceptor: z.string().nullable(),
    razonSocialReceptor: z.string().nullable(),
    condicionIvaReceptor: z.enum(CondicionIva).nullable(),
    tipoDocumentoReceptor: z.enum(TipoDocumento).nullable(),
    numeroDocumentoReceptor: z.string().nullable(),
    ventaId: z.number().int(),
    /** Número con el que se muestra la venta: `V-00412`. */
    venta: z.string(),
    /** Solo en las notas: el comprobante al que se asocian (RNS-CMP-02). */
    comprobanteOriginalId: z.number().int().nullable(),
    /** Denominación del comprobante original: «Factura B 00001-00000012». */
    comprobanteOriginal: z.string().nullable(),
    /** `null` en los comprobantes que no llevan autorización de ARCA: el ticket y sus notas (RNS-CMP-06). */
    tipoAutorizacion: z.enum(TipoAutorizacion).nullable(),
    codigoAutorizacion: z.string().nullable(),
    /** Fecha sin hora, `AAAA-MM-DD`. */
    fechaVencimientoAutorizacion: z.string().nullable(),
    /** Motivo con el que ARCA rechazó la autorización de un comprobante que sigue pendiente. */
    motivoRechazoAutorizacion: z.string().nullable(),
  })
  .meta({ id: 'ComprobanteFila' });
export type ComprobanteFilaDto = z.infer<typeof comprobanteFilaDto>;

/** Resultado de facturar varias ventas: las facturas emitidas y las ventas que no pudieron facturarse, con su motivo. */
export const facturacionLoteDto = z
  .object({
    emitidos: z.array(comprobanteFilaDto),
    rechazadas: z.array(
      z.object({
        ventaId: z.number().int(),
        /** Código del error que impidió facturarla. */
        code: z.string(),
        mensaje: z.string(),
        /** Lo que informó ARCA, si el motivo es un rechazo suyo. */
        detalle: z.string().nullable(),
      }),
    ),
  })
  .meta({ id: 'FacturacionLote' });
export type FacturacionLoteDto = z.infer<typeof facturacionLoteDto>;
