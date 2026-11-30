import { z } from 'zod';
import { CondicionTributaria, MetodoPagoProveedor } from './proveedor.entity';

export const proveedorFilaDto = z
  .object({
    id: z.number().int(),
    razonSocial: z.string(),
    /** 11 dígitos, sin guiones. */
    cuit: z.string(),
    condicionTributaria: z.enum(CondicionTributaria),
    plazoEntregaDias: z.number().int(),
    /** En pesos, con dos decimales. */
    montoMinimoCompra: z.number(),
    activo: z.boolean(),
  })
  .meta({ id: 'ProveedorFila' });
export type ProveedorFilaDto = z.infer<typeof proveedorFilaDto>;

export const proveedorDetalleDto = proveedorFilaDto
  .extend({
    email: z.string(),
    telefono: z.string(),
    /** En el orden de los métodos de pago del modelo. */
    metodosPago: z.array(z.enum(MetodoPagoProveedor)),
    /** Fecha y hora del alta (ISO 8601, UTC). */
    fechaCreacion: z.iso.datetime(),
  })
  .meta({ id: 'ProveedorDetalle' });
export type ProveedorDetalleDto = z.infer<typeof proveedorDetalleDto>;
