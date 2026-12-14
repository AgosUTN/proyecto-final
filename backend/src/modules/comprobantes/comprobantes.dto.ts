import { z } from 'zod';
import { CondicionIva } from '../../shared/condicion-iva';
import { TipoDocumento } from '../../shared/tipo-documento';
import { arrepentimientoDto } from '../ventas/ventas.dto';
import { LetraComprobante, TipoAutorizacion, TipoComprobante } from './comprobante.entity';
import { FormaReintegro } from './nota-credito.entity';
import { MotivoSinNota } from './notas-credito.reglas';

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
    /** Lo que resta acreditar de una factura o de un ticket; `null` en las notas. */
    saldo: z.number().nullable(),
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

/** Lo que resta acreditar de una venta con una nota de crédito parcial. Los importes llevan el IVA incluido. */
export const acreditacionDto = z
  .object({
    ventaId: z.number().int(),
    /** Número con el que se muestra la venta: `V-00412`. */
    venta: z.string(),
    /** Por qué la venta no admite una nota; `null` si la admite. */
    motivo: z.enum(MotivoSinNota).nullable(),
    /** Factura o ticket que acredita la nota; `null` si la venta no tiene comprobantes. */
    comprobante: z
      .object({
        id: z.number().int(),
        tipo: z.enum(TipoComprobante),
        letra: z.enum(LetraComprobante),
        denominacion: z.string(),
        fechaEmision: z.iso.datetime(),
        importeTotal: z.number(),
        importeIva: z.number(),
        cuitReceptor: z.string().nullable(),
        razonSocialReceptor: z.string().nullable(),
        tipoDocumentoReceptor: z.enum(TipoDocumento).nullable(),
        numeroDocumentoReceptor: z.string().nullable(),
      })
      .nullable(),
    /** Lo que resta acreditar del comprobante. */
    saldo: z.number(),
    /** Plazo en el que el comprador puede arrepentirse; `null` si la venta no es a distancia. */
    arrepentimiento: arrepentimientoDto.nullable(),
    lineas: z.array(
      z.object({
        lineaVentaId: z.number().int(),
        producto: z.string(),
        codigoSku: z.string(),
        color: z.string().nullable(),
        material: z.string().nullable(),
        tamanio: z.string().nullable(),
        cantidad: z.number().int(),
        /** Unidades que ya no pueden devolverse: las de las notas y las de las devoluciones en curso o procesadas. */
        devueltas: z.number().int(),
        /** De ellas, las de devoluciones en curso, que todavía no tienen su nota de crédito. */
        enTramite: z.number().int(),
        /** Lo que pagó el cliente por la línea, con su descuento. */
        importe: z.number(),
        /** Lo que ya se acreditó de ella. */
        importeAcreditado: z.number(),
        alicuotaIva: z.number(),
      }),
    ),
    envio: z.object({
      importe: z.number(),
      acreditado: z.number(),
      alicuotaIva: z.number(),
    }),
    /** Formas en que se devuelve el importe, según cómo se cobró la venta. La primera es la que se propone. */
    formasReintegro: z.array(z.enum(FormaReintegro)),
    /** Lo que el procesador de pagos todavía puede reintegrar; `null` si no cobró la venta. */
    reintegrable: z.number().nullable(),
    /** Cuotas sin cobrar de una venta mayorista, de la que vence primero a la última: la nota las descuenta antes. */
    cuotasPendientes: z.array(
      z.object({
        numeroCuota: z.number().int(),
        fechaVencimiento: z.iso.date(),
        saldo: z.number(),
      }),
    ),
  })
  .meta({ id: 'AcreditacionDeVenta' });
export type AcreditacionDto = z.infer<typeof acreditacionDto>;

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
