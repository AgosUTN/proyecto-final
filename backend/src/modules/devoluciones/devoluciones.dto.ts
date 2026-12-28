import { z } from 'zod';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { EstadoFacturacion, EstadoVenta } from '../ventas/venta.entity';
import { EstadoDevolucion, MetodoDevolucion, MotivoDevolucion } from './devolucion.entity';

const varianteDto = {
  varianteId: z.number().int(),
  producto: z.string(),
  codigoSku: z.string(),
  color: z.string().nullable(),
  material: z.string().nullable(),
  tamanio: z.string().nullable(),
};

export const devolucionFilaDto = z
  .object({
    id: z.number().int(),
    /** Número de gestión: `D-00012`. */
    numero: z.string(),
    ventaId: z.number().int(),
    /** Número de la venta: `V-00412`. */
    venta: z.string(),
    ...varianteDto,
    cantidadDevuelta: z.number().int(),
    motivo: z.enum(MotivoDevolucion),
    estado: z.enum(EstadoDevolucion),
    fechaDevolucion: z.iso.datetime(),
    /** Lo pagado por las unidades devueltas. */
    importeReembolso: z.number(),
    importeEnvioReembolsado: z.number(),
  })
  .meta({ id: 'DevolucionFila' });
export type DevolucionFilaDto = z.infer<typeof devolucionFilaDto>;

export const devolucionDetalleDto = devolucionFilaDto
  .extend({
    canal: z.enum(NombreCanalVenta),
    estadoVenta: z.enum(EstadoVenta),
    estadoFacturacion: z.enum(EstadoFacturacion),
    fechaVenta: z.iso.datetime(),
    /** Cliente mayorista, si la venta lo tiene. */
    clienteMayorista: z.string().nullable(),
    cantidadVendida: z.number().int(),
    precioUnitarioReembolso: z.number(),
    metodoDevolucion: z.enum(MetodoDevolucion),
    /** Métodos de reintegro que admite la venta. */
    metodosDisponibles: z.array(z.enum(MetodoDevolucion)),
    /** Lo que cancelaría o canceló cuotas pendientes de la venta; se reintegra en dinero el resto. */
    importeImputadoCuotas: z.number(),
    evaluacion: z
      .object({
        devolucionAprobada: z.boolean(),
        reembolsaEnvio: z.boolean(),
        observaciones: z.string().nullable(),
        fechaEvaluacion: z.iso.datetime(),
        evaluador: z.string(),
      })
      .nullable(),
    /** Propuesta para la evaluación (RNS-DEV-09): si el motivo es imputable y la venta tiene envío. */
    reembolsaEnvioPropuesto: z.boolean(),
    /** La nota de crédito está emitida y el reintegro del procesador de pagos no se concretó. */
    reintegroPendiente: z.boolean(),
    /** Lo que se reintegra en dinero: el total menos lo que cancela de las cuotas. */
    importeReintegro: z.number(),
    totalEnvioVenta: z.number(),
    aptoReingreso: z.boolean().nullable(),
    observacionesRecepcion: z.string().nullable(),
    referenciaReintegro: z.string().nullable(),
    fechaProcesamiento: z.iso.datetime().nullable(),
    /** Nota de crédito: `Nota de crédito B 00001-00000012`. */
    notaCredito: z.object({ id: z.number().int(), denominacion: z.string() }).nullable(),
  })
  .meta({ id: 'DevolucionDetalle' });
export type DevolucionDetalleDto = z.infer<typeof devolucionDetalleDto>;

/** Venta que admite una solicitud, para el selector. */
export const ventaDevolvibleDto = z
  .object({
    id: z.number().int(),
    numero: z.string(),
    fechaVenta: z.iso.datetime(),
    canal: z.enum(NombreCanalVenta),
    /** Cliente mayorista, receptor de la factura o destinatario, según lo que tenga la venta. */
    cliente: z.string().nullable(),
    totalNeto: z.number(),
    estado: z.enum(EstadoVenta),
  })
  .meta({ id: 'VentaDevolvible' });
export type VentaDevolvibleDto = z.infer<typeof ventaDevolvibleDto>;

/** Venta con lo que queda por devolver de cada línea (CUU10.1). */
export const ventaParaDevolverDto = ventaDevolvibleDto
  .extend({
    /** Día de la entrega (`AAAA-MM-DD`): el del pedido o el de la venta. */
    entrega: z.iso.date(),
    diasDesdeEntrega: z.number().int(),
    /** Plazo de los motivos no imputables al negocio (POLITICA_DEVOLUCION). */
    diasSinMotivo: z.number().int(),
    metodoInicial: z.enum(MetodoDevolucion),
    lineas: z.array(
      z.object({
        lineaVentaId: z.number().int(),
        ...varianteDto,
        cantidad: z.number().int(),
        subtotal: z.number(),
        /** Cantidad en devoluciones no rechazadas. */
        /** Unidades que ya no pueden devolverse: las de las devoluciones vigentes y las de las notas de crédito. */
        solicitada: z.number().int(),
        /** De ellas, las que acreditaron notas de crédito emitidas desde el detalle de la venta. */
        devueltasPorNota: z.number().int(),
        devolvible: z.number().int(),
      }),
    ),
  })
  .meta({ id: 'VentaParaDevolver' });
export type VentaParaDevolverDto = z.infer<typeof ventaParaDevolverDto>;
