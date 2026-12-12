import { formatearArs } from '@core/formatters/ars.pipe';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { textoDeDias } from '@shared/data-access/vencimientos';
import { FuenteReferencia } from '@shared/ui';
import {
  CondicionPagoReferencia,
  ProveedorReferencia,
  TipoOrdenCompra,
  VarianteElegibleDto,
} from './models/orden-compra.dto';
import { nombreVariante } from './orden-compra';
import { OrdenesCompraApi } from './ordenes-compra.api';

/** Proveedores activos, los únicos que reciben órdenes nuevas (RNS-OC-09). */
export function fuenteProveedores(api: OrdenesCompraApi): FuenteReferencia<ProveedorReferencia> {
  const cuit = (p: ProveedorReferencia) => (p.cuit ? formatearCuit(p.cuit) : null);
  return {
    nombre: { singular: 'proveedor', plural: 'proveedores' },
    clave: (p) => p.id,
    etiqueta: (p) => p.razonSocial,
    codigo: cuit,
    columnas: [
      {
        clave: 'razonSocial',
        encabezado: 'Razón social',
        principal: true,
        valor: (p) => p.razonSocial,
      },
      { clave: 'cuit', encabezado: 'CUIT', valor: cuit },
      {
        clave: 'plazoEntregaDias',
        encabezado: 'Plazo de entrega',
        alinear: 'fin',
        secundaria: true,
        valor: (p) =>
          p.plazoEntregaDias === undefined
            ? null
            : p.plazoEntregaDias === 0
              ? 'Inmediato'
              : textoDeDias(p.plazoEntregaDias),
      },
      {
        clave: 'montoMinimoCompra',
        encabezado: 'Monto mínimo',
        alinear: 'fin',
        secundaria: true,
        valor: (p) =>
          p.montoMinimoCompra === undefined
            ? null
            : p.montoMinimoCompra === 0
              ? 'Sin mínimo'
              : formatearArs(p.montoMinimoCompra),
      },
    ],
    buscar: (consulta) => api.buscarProveedores(consulta),
    paginada: true,
    descripcion: 'Proveedores activos, los únicos que reciben órdenes de compra nuevas.',
    ficha: 'proveedor',
  };
}

/** Condiciones de pago activas (decisiones de implementación, ORDEN_COMPRA). */
export function fuenteCondiciones(
  api: OrdenesCompraApi,
): FuenteReferencia<CondicionPagoReferencia> {
  return {
    nombre: { singular: 'condición de pago', plural: 'condiciones de pago', femenino: true },
    clave: (c) => c.id,
    etiqueta: (c) => c.nombre,
    columnas: [
      { clave: 'nombre', encabezado: 'Nombre', principal: true, valor: (c) => c.nombre },
      {
        clave: 'cantidadCuotas',
        encabezado: 'Cuotas',
        alinear: 'fin',
        valor: (c) => c.cantidadCuotas,
      },
      {
        clave: 'diasPrimeraCuota',
        encabezado: 'Primera cuota',
        alinear: 'fin',
        valor: (c) =>
          c.diasPrimeraCuota === undefined ? null : textoDeDias(c.diasPrimeraCuota),
      },
      {
        clave: 'diasEntreCuotas',
        encabezado: 'Entre cuotas',
        alinear: 'fin',
        secundaria: true,
        valor: (c) =>
          c.diasEntreCuotas === undefined || c.cantidadCuotas === 1
            ? '—'
            : textoDeDias(c.diasEntreCuotas),
      },
    ],
    buscar: (consulta) => api.buscarCondicionesPago(consulta),
    ficha: 'condicion-pago',
  };
}

/** Contexto de una línea para buscar sus variantes: el proveedor de la orden y lo que cargaron las demás líneas. */
export interface ContextoLinea {
  proveedorId: () => number | null;
  /** Razón social del proveedor, para la bajada de la lista completa. */
  proveedor: () => string;
  /** Tipo de las demás líneas: una orden es de bienes o de servicios. */
  tipo: () => TipoOrdenCompra | null;
  /** Variantes de las demás líneas, que no se pueden volver a elegir. */
  enLaOrden: (varianteId: number) => boolean;
}

/**
 * Variantes de una línea (mockup 38): activas, de productos activos del proveedor (RNS-OC-10) y del tipo de las demás
 * líneas. Las que ya figuran en otra línea se muestran sin poder elegirse.
 */
export function fuenteVariantes(
  api: OrdenesCompraApi,
  contexto: ContextoLinea,
): FuenteReferencia<VarianteElegibleDto> {
  return {
    nombre: { singular: 'variante', plural: 'variantes', femenino: true },
    clave: (v) => v.varianteId,
    etiqueta: nombreVariante,
    codigo: (v) => v.codigoSku,
    columnas: [
      { clave: 'codigoSku', encabezado: 'SKU', valor: (v) => v.codigoSku },
      { clave: 'producto', encabezado: 'Variante', principal: true, valor: nombreVariante },
      {
        clave: 'costoVigente',
        encabezado: 'Costo vigente',
        alinear: 'fin',
        valor: (v) => (v.costoVigente === null ? 'Sin costo' : formatearArs(v.costoVigente)),
      },
    ],
    buscar: (consulta) => api.buscarVariantes(consulta, contexto.proveedorId() ?? 0, contexto.tipo()),
    paginada: true,
    amplia: true,
    get descripcion() {
      return `Variantes activas de los productos que provee ${contexto.proveedor()}. Las que ya figuran en la orden no se pueden elegir.`;
    },
    noElegible: (v) => (contexto.enLaOrden(v.varianteId) ? 'En la orden' : null),
  };
}
