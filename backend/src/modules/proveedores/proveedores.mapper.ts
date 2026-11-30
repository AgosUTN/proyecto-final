import { dinero } from '../../shared/dinero';
import type { Proveedor } from './proveedor.entity';
import type { ProveedorDetalleDto, ProveedorFilaDto } from './proveedores.dto';

export const ProveedorMapper = {
  fila: (p: Proveedor): ProveedorFilaDto => ({
    id: p.id,
    razonSocial: p.razonSocial,
    cuit: p.cuit,
    condicionTributaria: p.condicionTributaria,
    plazoEntregaDias: p.plazoEntregaDias,
    montoMinimoCompra: dinero.redondear(Number(p.montoMinimoCompra)),
    activo: p.activo,
  }),
  detalle: (p: Proveedor): ProveedorDetalleDto => ({
    ...ProveedorMapper.fila(p),
    email: p.email,
    telefono: p.telefono,
    metodosPago: [...p.metodosPago],
    fechaCreacion: p.fechaCreacion.toISOString(),
  }),
};
