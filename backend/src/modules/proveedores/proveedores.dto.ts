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
    /** Tasa nominal anual de mora, de 0 a 100 con dos decimales. */
    tasaInteresMoraAnual: z.number(),
    /** Condición de pago habitual, que puede haberse desactivado después de asignarla. */
    condicionPagoHabitual: z.object({ id: z.number().int(), nombre: z.string() }).nullable(),
  })
  .meta({ id: 'ProveedorDetalle' });
export type ProveedorDetalleDto = z.infer<typeof proveedorDetalleDto>;
