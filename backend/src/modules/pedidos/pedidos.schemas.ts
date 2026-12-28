import { z } from 'zod';
import { montoPositivoSchema, montoSchema } from '../../shared/dinero';
import { esquemaPagina } from '../../shared/http/paginacion';
import { EstadoPedido, OperadorLogistico } from './pedido.entity';

/** Bultos de un pedido como máximo (decisiones de implementación, BULTO). */
export const BULTOS_MAXIMOS = 20;
const MEDIDA_MAXIMA = 999_999.99;

/** Peso o medida de un bulto: mayor que 0, con hasta dos decimales (decisiones de implementación, BULTO). */
const medidaSchema = z
  .number()
  .positive()
  .max(MEDIDA_MAXIMA)
  .refine((valor) => Math.abs(valor * 100 - Math.round(valor * 100)) < 1e-6, { abort: true });

/** Texto opcional: vacío, nulo o ausente se guarda como nulo. */
const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .nullish()
    .transform((valor) => valor || null);

const bultoSchema = z
  .object({
    pesoKg: medidaSchema,
    largoCm: medidaSchema,
    anchoCm: medidaSchema,
    altoCm: medidaSchema,
    /** Subtotal de las líneas que contiene (RNS-ENV-09). */
    valorDeclarado: montoPositivoSchema,
  })
  .strict()
  .meta({ id: 'BultoAlta' });

/** Reemplaza los bultos del pedido (RNS-ENV-08 y RNS-ENV-15). */
export const bultosSchema = z
  .object({ bultos: z.array(bultoSchema).max(BULTOS_MAXIMOS) })
  .strict()
  .meta({ id: 'BultosPedido' });
export type BultosDto = z.infer<typeof bultosSchema>;

/**
 * Datos que se modifican después de crearse el pedido. La fecha estimada, hasta el despacho; el código de seguimiento
 * y el costo del operador, desde el despacho (decisiones de implementación, PEDIDO).
 */
export const pedidoEdicionSchema = z
  .object({
    fechaEntregaEstimada: z.iso.date(),
    observaciones: textoOpcional(500),
    codigoSeguimiento: textoOpcional(100),
    costoEnvioOperador: montoSchema.nullable(),
  })
  .strict()
  .meta({ id: 'PedidoEdicion' });
export type PedidoEdicionDto = z.infer<typeof pedidoEdicionSchema>;

/** Despacho (RNS-ENV-13): el operador es obligatorio; el seguimiento y el costo, si ya se conocen. */
export const despachoSchema = z
  .object({
    operadorLogistico: z.enum(OperadorLogistico),
    codigoSeguimiento: textoOpcional(100),
    costoEnvioOperador: montoSchema.nullable().default(null),
  })
  .strict()
  .meta({ id: 'DespachoPedido' });
export type DespachoDto = z.infer<typeof despachoSchema>;

export const pedidoPaginaSchema = esquemaPagina({
  ordenables: ['fechaEntregaEstimada', 'venta', 'destinatario', 'estado'],
  filtros: {
    estado: z.enum(EstadoPedido).optional(),
    operadorLogistico: z.enum(OperadorLogistico).optional(),
    /** El pedido de una venta, para enlazarlo desde su detalle. */
    ventaId: z.coerce.number().int().positive().optional(),
  },
});
export type PedidoPaginaDto = z.infer<typeof pedidoPaginaSchema>;
