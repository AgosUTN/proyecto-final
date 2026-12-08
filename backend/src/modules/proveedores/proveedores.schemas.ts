import { z } from 'zod';
import { cuitSchema } from '../../shared/cuit';
import { montoSchema } from '../../shared/dinero';
import { esquemaPagina, filtroInactivos } from '../../shared/http/paginacion';
import { porcentajeSchema } from '../../shared/porcentaje';
import { CondicionTributaria, MetodoPagoProveedor } from './proveedor.entity';

const campos = {
  razonSocial: z.string().trim().min(1).max(150),
  /** Con o sin guiones; se guarda con 11 dígitos. Formato y dígito verificador en el esquema (convenciones, sección 4). */
  cuit: cuitSchema,
  /** Se guarda en minúsculas. */
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  telefono: z.string().trim().min(6).max(30),
  /** De 0 a 365 días. Cero indica entrega inmediata. */
  plazoEntregaDias: z.number().int().min(0).max(365),
  /** Al menos un método; los repetidos se guardan una sola vez. */
  metodosPago: z.array(z.enum(MetodoPagoProveedor)).min(1),
  condicionTributaria: z.enum(CondicionTributaria),
  /** Con hasta dos decimales. Cero indica que no hay mínimo (RNS-OC-09). */
  montoMinimoCompra: montoSchema,
  /** Tasa nominal anual de mora: de 0 a 100, con hasta dos decimales (RNS-CPG-05). */
  tasaInteresMoraAnual: porcentajeSchema,
  /** Id de la condición de pago habitual, o `null` para no tener ninguna. Si se asigna, debe estar activa. */
  condicionPagoHabitualId: z.number().int().positive().nullable(),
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
