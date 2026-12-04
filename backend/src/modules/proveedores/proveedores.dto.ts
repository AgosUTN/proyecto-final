import { z } from 'zod';
import { CondicionTributaria, MetodoPagoProveedor } from './proveedor.entity';

export const proveedorFilaDto = z
  .object({
    id: z.number().int(),
    razonSocial: z.string(),
    /** Once dígitos, sin guiones. */
    cuit: z.string(),
    condicionTributaria: z.enum(CondicionTributaria),
    plazoEntregaDias: z.number().int(),
    /** Número con dos decimales. Cero indica que no hay mínimo. */
    montoMinimoCompra: z.number(),
    activo: z.boolean(),
  })
  .meta({ id: 'ProveedorFila' });
export type ProveedorFilaDto = z.infer<typeof proveedorFilaDto>;

export const proveedorDetalleDto = proveedorFilaDto
  .extend({
    email: z.string(),
    telefono: z.string(),
    /** Sin repetir, en el orden de los métodos de pago del modelo. */
    metodosPago: z.array(z.enum(MetodoPagoProveedor)),
  })
  .meta({ id: 'ProveedorDetalle' });
export type ProveedorDetalleDto = z.infer<typeof proveedorDetalleDto>;
