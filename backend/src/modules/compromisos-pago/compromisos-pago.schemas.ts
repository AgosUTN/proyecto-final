import { z } from 'zod';
import { montoSchema } from '../../shared/dinero';
import { esquemaPagina } from '../../shared/http/paginacion';
import { MetodoPagoProveedor } from '../proveedores/proveedor.entity';

const MOTIVO_MAXIMO = 500;

/** Día calendario, como `2026-12-12`. */
const dia = z.iso.date().optional();

/**
 * Situación por la que se filtra un compromiso. PENDIENTE, PAGADO y EN_RECLAMO son los estados guardados; VENCIDO y
 * POR_VENCER se infieren y alcanzan a los que no tienen pago, también a los que están en reclamo.
 */
export enum FiltroEstadoCompromiso {
  PENDIENTE = 'PENDIENTE',
  EN_RECLAMO = 'EN_RECLAMO',
  PAGADO = 'PAGADO',
  VENCIDO = 'VENCIDO',
  POR_VENCER = 'POR_VENCER',
}

export const compromisoPagoPaginaSchema = esquemaPagina({
  ordenables: ['vencimiento', 'proveedor', 'monto', 'id'],
  filtros: {
    proveedorId: z.coerce.number().int().positive().optional(),
    estado: z.enum(FiltroEstadoCompromiso).optional(),
    facturaId: z.coerce.number().int().positive().optional(),
    /** Vencen desde este día, inclusive. */
    desde: dia,
    /** Vencen hasta este día, inclusive. */
    hasta: dia,
  },
}).refine((query) => !query.desde || !query.hasta || query.desde <= query.hasta, { path: ['hasta'] });
export type CompromisoPagoPaginaDto = z.infer<typeof compromisoPagoPaginaSchema>;

export const reclamoAltaSchema = z
  .object({ motivo: z.string().trim().min(1).max(MOTIVO_MAXIMO) })
  .strict()
  .meta({ id: 'ReclamoCompromisoAlta' });
export type ReclamoAltaDto = z.infer<typeof reclamoAltaSchema>;

/** Texto opcional; vacío equivale a no informarlo. */
const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .nullish()
    .transform((valor) => valor || null);

/**
 * Pago de un compromiso por su total, con el interés hasta `fechaPago`. Lo que no cubre el saldo a favor se paga con
 * dinero; el servicio calcula ese importe y exige entonces el método y sus datos.
 */
export const pagoAltaSchema = z
  .object({
    /** Día del pago; por defecto, el de hoy. */
    fechaPago: z.iso
      .date()
      .nullish()
      .transform((valor) => valor ?? null),
    /** De 0 al saldo a favor disponible del proveedor. */
    montoSaldoAFavor: montoSchema,
    metodoPago: z
      .enum(MetodoPagoProveedor)
      .nullish()
      .transform((valor) => valor ?? null),
    numeroComprobante: textoOpcional(50),
    /** Solo se guarda en las transferencias. */
    numeroCuentaBancaria: textoOpcional(50),
    observaciones: textoOpcional(1000),
  })
  .strict()
  .meta({ id: 'PagoProveedorAlta' });
export type PagoAltaDto = z.infer<typeof pagoAltaSchema>;

/** Día al que se calcula la mora; por defecto, el de hoy. */
export const moraQuerySchema = z.object({ fecha: dia });
export type MoraQueryDto = z.infer<typeof moraQuerySchema>;

export const vencimientosQuerySchema = z.object({ proveedorId: z.coerce.number().int().positive().optional() });
export type VencimientosQueryDto = z.infer<typeof vencimientosQuerySchema>;

/** El contador no recibe parámetros. */
export const contadorQuerySchema = z.object({}).strict();
