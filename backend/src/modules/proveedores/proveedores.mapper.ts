import { centavosAMonto } from '../../shared/dinero';
import type { Proveedor } from './proveedor.entity';
import type { ProveedorDetalleDto, ProveedorFilaDto } from './proveedores.dto';
import { metodosDe } from './proveedores.metodos';

export const ProveedorMapper = {
  fila: (p: Proveedor): ProveedorFilaDto => ({
    id: p.id,
    razonSocial: p.razonSocial,
    cuit: p.cuit,
    condicionTributaria: p.condicionTributaria,
    plazoEntregaDias: p.plazoEntregaDias,
    montoMinimoCompra: centavosAMonto(p.montoMinimoCompra),
    activo: p.activo,
  }),
  /** Requiere la condición habitual cargada (`populate: ['condicionPagoHabitual']`). */
  detalle: (p: Proveedor): ProveedorDetalleDto => ({
    ...ProveedorMapper.fila(p),
    email: p.email,
    telefono: p.telefono,
    metodosPago: metodosDe(p.metodosPago),
    tasaInteresMoraAnual: Number(p.tasaInteresMoraAnual),
    condicionPagoHabitual: p.condicionPagoHabitual
      ? { id: p.condicionPagoHabitual.id, nombre: p.condicionPagoHabitual.nombre }
      : null,
  }),
};
