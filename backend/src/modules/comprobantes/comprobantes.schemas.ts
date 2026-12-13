import { z } from 'zod';
import { montoPositivoSchema } from '../../shared/dinero';
import { esquemaPagina } from '../../shared/http/paginacion';
import { receptorSchema } from '../ventas/ventas.schemas';
import { LetraComprobante, TipoAutorizacion, TipoComprobante } from './comprobante.entity';
import { FormaReintegro, MotivoNotaCredito } from './nota-credito.entity';

/** Mayor cantidad de ventas que se facturan en una misma operación. */
export const VENTAS_POR_LOTE = 50;

/**
 * Factura de una venta. `receptor` reemplaza los datos del comprador que tiene la venta: sirve para facturar, a pedido
 * del cliente, una venta registrada sin sus datos (decisiones de implementación, VENTA).
 */
export const facturaAltaSchema = z
  .object({
    ventaId: z.number().int().positive(),
    receptor: receptorSchema.optional(),
  })
  .strict()
  .meta({ id: 'FacturaAlta' });
export type FacturaAltaDto = z.infer<typeof facturaAltaSchema>;

/** Facturación de varias ventas en una misma operación, cada una con los datos del receptor que ya tiene. */
export const facturaLoteSchema = z
  .object({
    ventaIds: z.array(z.number().int().positive()).min(1).max(VENTAS_POR_LOTE),
  })
  .strict()
  .refine((lote) => new Set(lote.ventaIds).size === lote.ventaIds.length, { path: ['ventaIds'] })
  .meta({ id: 'FacturaLote' });
export type FacturaLoteDto = z.infer<typeof facturaLoteSchema>;

/** Nota de crédito por el saldo de una venta cancelada, emitida de nuevo después de anular la anterior. */
export const notaCancelacionSchema = z
  .object({
    ventaId: z.number().int().positive(),
  })
  .strict()
  .meta({ id: 'NotaCancelacion' });
export type NotaCancelacionDto = z.infer<typeof notaCancelacionSchema>;

/** Motivos de una devolución de productos (RNS-DEV-06). */
export const MOTIVOS_DE_DEVOLUCION = [
  MotivoNotaCredito.DEFECTO_FABRICACION,
  MotivoNotaCredito.PRODUCTO_EQUIVOCADO,
  MotivoNotaCredito.DANADO_EN_ENVIO,
  MotivoNotaCredito.CAMBIO_OPINION,
  MotivoNotaCredito.OTRO,
] as const;

/** Conceptos de un ajuste, sin devolución de productos. */
export const MOTIVOS_DE_AJUSTE = [
  MotivoNotaCredito.DESCUENTO,
  MotivoNotaCredito.BONIFICACION,
  MotivoNotaCredito.DIFERENCIA_PRECIO,
  MotivoNotaCredito.OTRO,
] as const;

const comunDeNota = {
  ventaId: z.number().int().positive(),
  /** Cómo se devuelve el importe. `null` si la nota solo descuenta cuotas sin cobrar de una venta mayorista. */
  formaReintegro: z.enum(FormaReintegro).nullable().default(null),
};

/**
 * Nota de crédito parcial de una venta: por los productos que devuelve el cliente o por un importe (decisiones de
 * implementación, COMPROBANTE).
 */
export const notaCreditoAltaSchema = z
  .discriminatedUnion('clase', [
    z
      .object({
        clase: z.literal('DEVOLUCION'),
        ...comunDeNota,
        motivo: z.enum(MOTIVOS_DE_DEVOLUCION),
        /** Figura en el comprobante. Obligatorio con el motivo OTRO. */
        detalle: z.string().trim().min(1).max(255).nullable().default(null),
        lineas: z
          .array(
            z
              .object({
                lineaVentaId: z.number().int().positive(),
                /** Unidades que devuelve el cliente. */
                cantidad: z.number().int().min(1),
                /** De las devueltas, las que vuelven al stock disponible. */
                cantidadAlStock: z.number().int().min(0),
              })
              .strict(),
          )
          .min(1),
        /** Acredita también el envío que pagó el cliente. */
        acreditaEnvio: z.boolean().default(false),
      })
      .strict(),
    z
      .object({
        clase: z.literal('AJUSTE'),
        ...comunDeNota,
        motivo: z.enum(MOTIVOS_DE_AJUSTE),
        detalle: z.string().trim().min(1).max(255),
        /** Con el IVA incluido. */
        importe: montoPositivoSchema,
      })
      .strict(),
  ])
  .superRefine((nota, ctx) => {
    if (nota.clase === 'AJUSTE') return;
    if (nota.motivo === MotivoNotaCredito.OTRO && !nota.detalle) {
      ctx.addIssue({ code: 'invalid_type', expected: 'string', path: ['detalle'], input: null });
    }
    const vistas = new Set<number>();
    nota.lineas.forEach((linea, indice) => {
      if (vistas.has(linea.lineaVentaId)) {
        ctx.addIssue({
          code: 'invalid_value',
          values: [],
          path: ['lineas', indice, 'lineaVentaId'],
          input: linea.lineaVentaId,
        });
      }
      vistas.add(linea.lineaVentaId);
      if (linea.cantidadAlStock > linea.cantidad) {
        ctx.addIssue({
          code: 'too_big',
          maximum: linea.cantidad,
          inclusive: true,
          origin: 'number',
          path: ['lineas', indice, 'cantidadAlStock'],
          input: linea.cantidadAlStock,
        });
      }
    });
  })
  .meta({ id: 'NotaCreditoAlta' });
export type NotaCreditoAltaDto = z.infer<typeof notaCreditoAltaSchema>;

/** Venta de la que se consulta lo que resta acreditar: `/api/comprobantes/nota-credito/venta/:ventaId`. */
export const ventaParamsSchema = z.object({ ventaId: z.coerce.number().int().positive() });
export type VentaParamsDto = z.infer<typeof ventaParamsSchema>;

/** Reintegro pendiente de una nota de crédito, que se solicita de nuevo o se registra por otra forma. */
export const reintegroSchema = z
  .object({ formaReintegro: z.enum(FormaReintegro) })
  .strict()
  .meta({ id: 'ReintegroDeNota' });
export type ReintegroDto = z.infer<typeof reintegroSchema>;

/** Papel de la factura: hoja A4 o tira de 80 mm, para la impresora del mostrador. */
export enum FormatoDeArchivo {
  HOJA = 'HOJA',
  TIRA = 'TIRA',
}
export const archivoConsultaSchema = z.object({ formato: z.enum(FormatoDeArchivo).optional() });
export type ArchivoConsultaDto = z.infer<typeof archivoConsultaSchema>;

/** Instante ISO 8601 con zona horaria: el frontend envía el inicio del día en la zona de Argentina. */
const instante = z.iso.datetime({ offset: true }).pipe(z.coerce.date()).optional();

export const comprobantePaginaSchema = esquemaPagina({
  ordenables: ['fecha', 'numero', 'total', 'id'],
  filtros: {
    tipo: z.enum(TipoComprobante).optional(),
    letra: z.enum(LetraComprobante).optional(),
    tipoAutorizacion: z.enum(TipoAutorizacion).optional(),
    ventaId: z.coerce.number().int().positive().optional(),
    /** Emitidos desde este instante, inclusive. */
    desde: instante,
    /** Emitidos antes de este instante, sin incluirlo. */
    hasta: instante,
  },
})
  // Lo más reciente primero, salvo que se pida otra dirección
  .extend({ direccion: z.enum(['asc', 'desc']).default('desc') })
  .refine((query) => !query.desde || !query.hasta || query.desde < query.hasta, { path: ['hasta'] });
export type ComprobantePaginaDto = z.infer<typeof comprobantePaginaSchema>;
