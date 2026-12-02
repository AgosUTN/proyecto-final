import { z } from 'zod';
import { montoSchema } from '../../shared/dinero';
import { esquemaPagina, filtroInactivos } from '../../shared/http/paginacion';
import { CondicionTributaria } from './proveedor.entity';

/** CUIT con o sin guiones: `20-12345678-6` o `20123456786`. */
const FORMATO_CUIT = /^\d{2}-?\d{8}-?\d$/;

const campos = {
  razonSocial: z.string().trim().min(1).max(150),
  /** Con o sin guiones; se guarda con 11 dígitos. El dígito verificador lo controla el servicio. */
  cuit: z
    .string()
    .trim()
    .regex(FORMATO_CUIT)
    .overwrite((cuit) => cuit.replace(/-/g, '')),
  /** Se guarda en minúsculas. */
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  telefono: z.string().trim().min(6).max(30),
  /** De 0 a 365 días. Cero indica entrega inmediata. */
  plazoEntregaDias: z.number().int().min(0).max(365),
  /** Texto libre: transferencia, cheque, efectivo. */
  metodosPago: z.string().trim().min(1).max(255),
  condicionTributaria: z.enum(CondicionTributaria),
  /** Con hasta dos decimales. Cero indica que no hay mínimo (RNS-OC-09). */
  montoMinimoCompra: montoSchema,
};

export const proveedorAltaSchema = z.object(campos).strict().meta({ id: 'ProveedorAlta' });
export type ProveedorAltaDto = z.infer<typeof proveedorAltaSchema>;

/** Formulario completo de edición (convenciones, sección 3.2). El estado se cambia con eliminar y reactivar. */
export const proveedorEdicionSchema = z.object(campos).strict().meta({ id: 'ProveedorEdicion' });
export type ProveedorEdicionDto = z.infer<typeof proveedorEdicionSchema>;

export const proveedorPaginaSchema = esquemaPagina({
  ordenables: ['razonSocial', 'cuit', 'plazoEntregaDias', 'montoMinimoCompra', 'id'],
  filtros: {
    ...filtroInactivos,
    /** Solo los proveedores con esa condición tributaria. */
    condicionTributaria: z.enum(CondicionTributaria).optional(),
  },
});
export type ProveedorPaginaDto = z.infer<typeof proveedorPaginaSchema>;
