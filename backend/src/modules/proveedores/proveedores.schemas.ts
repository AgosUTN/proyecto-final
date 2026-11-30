import { z } from 'zod';
import { cuitSchema } from '../../shared/cuit';
import { montoSchema } from '../../shared/dinero';
import { esquemaPagina, filtroInactivos } from '../../shared/http/paginacion';
import { CondicionTributaria, MetodoPagoProveedor } from './proveedor.entity';

const campos = {
  razonSocial: z.string().trim().min(1).max(150),
  /** Con o sin guiones; se guarda sin ellos. Dígito verificador válido. */
  cuit: cuitSchema,
  /** Se guarda en minúsculas. */
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  telefono: z.string().trim().min(1).max(30),
  plazoEntregaDias: z.number().int().min(0).max(365),
  /** Al menos un método; los repetidos se guardan una sola vez. */
  metodosPago: z.array(z.enum(MetodoPagoProveedor)).min(1),
  condicionTributaria: z.enum(CondicionTributaria),
  /** En pesos, de 0 en adelante y con hasta dos decimales. */
  montoMinimoCompra: montoSchema,
};

export const proveedorAltaSchema = z.object(campos).strict().meta({ id: 'ProveedorAlta' });
export type ProveedorAltaDto = z.infer<typeof proveedorAltaSchema>;

/** Formulario completo de edición (convenciones, sección 3.2). El estado se cambia con eliminar y reactivar. */
export const proveedorEdicionSchema = z.object(campos).strict().meta({ id: 'ProveedorEdicion' });
export type ProveedorEdicionDto = z.infer<typeof proveedorEdicionSchema>;

export const proveedorPaginaSchema = esquemaPagina({
  ordenables: ['razonSocial', 'plazoEntregaDias', 'montoMinimoCompra', 'id'],
  filtros: {
    ...filtroInactivos,
    /** Solo los proveedores con esa condición tributaria. */
    condicionTributaria: z.enum(CondicionTributaria).optional(),
  },
});
export type ProveedorPaginaDto = z.infer<typeof proveedorPaginaSchema>;
