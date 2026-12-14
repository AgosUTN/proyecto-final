import { z } from 'zod';
import { comprobanteReferenciaDto } from '../comprobantes-proveedor/comprobante-referencia';
import { TipoProducto } from '../productos/producto.entity';
import { recepcionReferenciaDto } from '../recepciones/recepcion-referencia';
import { EstadoOrdenCompra } from './orden-compra.entity';

export const ordenCompraFilaDto = z
  .object({
    id: z.number().int(),
    /** `OC-2026-0001`. */
    numeroOrden: z.string(),
    /** Día de emisión (`2026-12-12`). */
    fechaEmision: z.iso.date(),
    fechaEntregaEstimada: z.iso.date(),
    estado: z.enum(EstadoOrdenCompra),
    /** Una orden es de bienes o de servicios. */
    tipo: z.enum(TipoProducto),
    proveedorId: z.number().int(),
    proveedor: z.string(),
    montoTotal: z.number(),
  })
  .meta({ id: 'OrdenCompraFila' });
export type OrdenCompraFilaDto = z.infer<typeof ordenCompraFilaDto>;

export const lineaOrdenCompraDto = z
  .object({
    id: z.number().int(),
    varianteId: z.number().int(),
    codigoSku: z.string(),
    productoId: z.number().int(),
    producto: z.string(),
    tipo: z.enum(TipoProducto),
    color: z.string().nullable(),
    material: z.string().nullable(),
    tamanio: z.string().nullable(),
    cantidadSolicitada: z.number().int(),
    precioUnitario: z.number(),
    subtotal: z.number(),
    /** Unidades conformes o aceptadas de las recepciones registradas. */
    cantidadRecibida: z.number().int(),
    /** Tomada por los remitos o las facturas que consumieron la línea. */
    cantidadConsumida: z.number().int(),
    /** Facturas menos notas de crédito. */
    cantidadFacturada: z.number().int(),
    /**
     * Lo que falta recibir (bien) o facturar (servicio) en una orden Enviada o Parcialmente recibida; 0 en los demás
     * estados.
     */
    cantidadPendiente: z.number().int(),
  })
  .meta({ id: 'LineaOrdenCompra' });
export type LineaOrdenCompraDto = z.infer<typeof lineaOrdenCompraDto>;

export const ordenCompraDetalleDto = ordenCompraFilaDto
  .extend({
    /** CUIT del proveedor, con 11 dígitos. */
    cuitProveedor: z.string(),
    condicionPagoId: z.number().int(),
    /** Nombre actual de la condición elegida; los valores que rigen son las copias de la orden. */
    condicionPago: z.string(),
    /** Copias de la condición de pago al guardar. */
    cantidadCuotas: z.number().int(),
    diasPrimeraCuota: z.number().int(),
    diasEntreCuotas: z.number().int(),
    /** Copia de la tasa de mora del proveedor al guardar. */
    tasaInteresMoraAnual: z.number(),
    observaciones: z.string().nullable(),
    /**
     * Nombre de usuario de quien emitió la orden. Nulo solo en las órdenes emitidas antes de que se registrara quién
     * las emite.
     */
    usuarioEmision: z.string().nullable(),
    /** Del cierre con faltante; nulos en los demás estados. */
    motivoCierre: z.string().nullable(),
    fechaCierre: z.iso.datetime().nullable(),
    lineas: z.array(lineaOrdenCompraDto),
    /** Remitos que recibieron alguna de sus líneas. */
    recepciones: z.array(recepcionReferenciaDto),
    /** Facturas y notas de crédito de sus líneas, también las anuladas. */
    comprobantes: z.array(comprobanteReferenciaDto),
  })
  .meta({ id: 'OrdenCompraDetalle' });
export type OrdenCompraDetalleDto = z.infer<typeof ordenCompraDetalleDto>;

export const varianteElegibleDto = z
  .object({
    varianteId: z.number().int(),
    codigoSku: z.string(),
    productoId: z.number().int(),
    producto: z.string(),
    tipo: z.enum(TipoProducto),
    color: z.string().nullable(),
    material: z.string().nullable(),
    tamanio: z.string().nullable(),
    /** Costo vigente del producto (RNS-STK-18), que precarga el precio de la línea; nulo si todavía no rige ninguno. */
    costoVigente: z.number().nullable(),
    /** Stock disponible de la variante; nulo en un servicio, que no tiene stock. */
    disponible: z.number().int().nullable(),
    /** Pedido a proveedores y todavía no recibido (RNS-MOV-07); nulo en un servicio. */
    pendiente: z.number().int().nullable(),
    /** Stock mínimo del producto; nulo en un servicio. */
    stockMinimo: z.number().int().nullable(),
  })
  .meta({ id: 'VarianteElegibleOrdenCompra' });
export type VarianteElegibleDto = z.infer<typeof varianteElegibleDto>;

export const sugerenciaReposicionDto = z
  .object({
    varianteId: z.number().int(),
    codigoSku: z.string(),
    productoId: z.number().int(),
    producto: z.string(),
    color: z.string().nullable(),
    material: z.string().nullable(),
    tamanio: z.string().nullable(),
    /** Stock disponible de la variante. */
    disponible: z.number().int(),
    /** Pedido a proveedores y todavía no recibido (RNS-MOV-07). */
    pendiente: z.number().int(),
    /** Stock mínimo del producto. */
    stockMinimo: z.number().int(),
    /** Unidades vendidas en los últimos 90 días, en ventas no canceladas de todos los canales. */
    vendidas: z.number().int(),
    /** Stock mínimo más la demanda de 30 días y del plazo de entrega del proveedor, menos lo disponible y lo pendiente. */
    cantidadSugerida: z.number().int(),
    /** Costo vigente del producto (RNS-STK-18), que precarga el precio de la línea; nulo si todavía no rige ninguno. */
    costoVigente: z.number().nullable(),
    /** Sin ventas en los últimos 90 días: la cantidad solo repone el stock mínimo. */
    bajaConfianza: z.boolean(),
  })
  .meta({ id: 'SugerenciaReposicion' });
export type SugerenciaReposicionDto = z.infer<typeof sugerenciaReposicionDto>;

export const proveedorConSugerenciasDto = z
  .object({
    proveedorId: z.number().int(),
    razonSocial: z.string(),
    /** CUIT con 11 dígitos. */
    cuit: z.string(),
    /** Días que tarda en entregar: definen la cantidad sugerida. */
    plazoEntregaDias: z.number().int(),
    /** Variantes que se sugiere pedirle. */
    variantes: z.number().int(),
  })
  .meta({ id: 'ProveedorConSugerencias' });
export type ProveedorConSugerenciasDto = z.infer<typeof proveedorConSugerenciasDto>;
