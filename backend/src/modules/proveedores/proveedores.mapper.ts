import { centavosAMonto } from '../../shared/dinero';
import { MetodoPagoProveedor, type Proveedor } from './proveedor.entity';
import type { ProveedorDetalleDto, ProveedorFilaDto } from './proveedores.dto';

const METODOS = Object.values(MetodoPagoProveedor);

/** Métodos de pago guardados como códigos separados por comas. Un texto que no es un código se omite. */
function metodosDe(texto: string): MetodoPagoProveedor[] {
  const guardados = new Set(texto.split(',').map((metodo) => metodo.trim()));
  return METODOS.filter((metodo) => guardados.has(metodo));
}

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
