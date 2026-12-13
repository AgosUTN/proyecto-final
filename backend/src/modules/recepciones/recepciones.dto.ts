import { z } from 'zod';
import { TipoMovimientoStock } from '../stock/movimiento-stock.entity';
import { EstadoOrdenCompra } from '../ordenes-compra/orden-compra.entity';
import { EstadoProducto, ResolucionIncidencia } from './linea-recepcion.entity';

/** Datos de la variante de una línea. */
const variante = {
  varianteId: z.number().int(),
  codigoSku: z.string(),
  productoId: z.number().int(),
  producto: z.string(),
  color: z.string().nullable(),
  material: z.string().nullable(),
  tamanio: z.string().nullable(),
};

export const recepcionFilaDto = z
  .object({
    id: z.number().int(),
    numeroRemito: z.string(),
    /** Día de la recepción (`2026-12-12`). */
    fechaRecepcion: z.iso.date(),
    proveedorId: z.number().int(),
    proveedor: z.string(),
    /** Números de las órdenes asociadas; vacío en una recepción sin orden. */
    ordenes: z.array(z.string()),
    /** Suma de lo recibido en todos los estados. */
    unidadesRecibidas: z.number().int(),
    /** Líneas no conformes o con faltante que todavía no tienen resolución. */
    incidenciasPendientes: z.number().int(),
    /** Nombre de usuario de quien recibió. */
    receptor: z.string(),
  })
  .meta({ id: 'RecepcionFila' });
export type RecepcionFilaDto = z.infer<typeof recepcionFilaDto>;

export const ordenDeRecepcionDto = z
  .object({
    id: z.number().int(),
    numeroOrden: z.string(),
    estado: z.enum(EstadoOrdenCompra),
    /** Si puede cerrarse con faltante: está PARCIALMENTE_RECIBIDA (RNS-OC-07). */
    cerrable: z.boolean(),
  })
  .meta({ id: 'OrdenDeRecepcion' });
export type OrdenDeRecepcionDto = z.infer<typeof ordenDeRecepcionDto>;

export const lineaRecepcionDto = z
  .object({
    id: z.number().int(),
    ...variante,
    /** Línea de orden que consumió; nula sin orden o en una variante que no figuraba en las órdenes. */
    lineaOrdenId: z.number().int().nullable(),
    ordenId: z.number().int().nullable(),
    numeroOrden: z.string().nullable(),
    /** Copia de la cantidad solicitada en la orden; 0 sin línea de orden. */
    cantidadSolicitada: z.number().int(),
    /** Lo que declara el remito: solo en la línea principal del ítem (RNS-REC-08). */
    cantidadRemito: z.number().int(),
    cantidadRecibida: z.number().int(),
    /** Recibida menos solicitada. */
    diferencia: z.number().int(),
    estadoProducto: z.enum(EstadoProducto),
    observacion: z.string().nullable(),
    /** Lo que dice el remito y no llegó; solo en la línea principal del ítem. */
    faltante: z.number().int(),
    /** Si es no conforme o tiene faltante. */
    incidencia: z.boolean(),
    /** Las que admite mientras no tenga resolución; vacía en las demás. */
    resolucionesPermitidas: z.array(z.enum(ResolucionIncidencia)),
    resolucion: z.enum(ResolucionIncidencia).nullable(),
    fechaEntregaComprometida: z.iso.date().nullable(),
    fechaResolucion: z.iso.datetime().nullable(),
    observacionResolucion: z.string().nullable(),
    /** Nombre de usuario de quien la resolvió. */
    usuarioResolucion: z.string().nullable(),
  })
  .meta({ id: 'LineaRecepcion' });
export type LineaRecepcionDto = z.infer<typeof lineaRecepcionDto>;

export const movimientoDeRecepcionDto = z
  .object({
    id: z.number().int(),
    tipo: z.enum(TipoMovimientoStock),
    fecha: z.iso.datetime(),
    lineaRecepcionId: z.number().int(),
    varianteId: z.number().int(),
    codigoSku: z.string(),
    producto: z.string(),
    cantidad: z.number().int(),
    usuario: z.string().nullable(),
  })
  .meta({ id: 'MovimientoDeRecepcion' });
export type MovimientoDeRecepcionDto = z.infer<typeof movimientoDeRecepcionDto>;

export const recepcionDetalleDto = recepcionFilaDto
  .omit({ ordenes: true })
  .extend({
    /** CUIT del proveedor, con 11 dígitos. */
    cuitProveedor: z.string(),
    observaciones: z.string().nullable(),
    /** Momento en que se registró. */
    fechaRegistro: z.iso.datetime(),
    /** Aprobación de una tolerancia de cantidad superada; nulos si ninguna línea la superó. */
    aprobador: z.string().nullable(),
    fechaAprobacion: z.iso.datetime().nullable(),
    motivoAprobacion: z.string().nullable(),
    /** Si tiene el archivo del remito adjunto. */
    tieneRemito: z.boolean(),
    ordenes: z.array(ordenDeRecepcionDto),
    lineas: z.array(lineaRecepcionDto),
    /** Entradas al stock de las unidades conformes y aceptadas. */
    movimientos: z.array(movimientoDeRecepcionDto),
  })
  .meta({ id: 'RecepcionDetalle' });
export type RecepcionDetalleDto = z.infer<typeof recepcionDetalleDto>;

export const incidenciaDto = z
  .object({
    lineaId: z.number().int(),
    recepcionId: z.number().int(),
    numeroRemito: z.string(),
    fechaRecepcion: z.iso.date(),
    proveedorId: z.number().int(),
    proveedor: z.string(),
    /** Orden de la línea; nula sin línea de orden. */
    orden: ordenDeRecepcionDto.nullable(),
    ...variante,
    estadoProducto: z.enum(EstadoProducto),
    /** Lo que declara el remito para el ítem. */
    cantidadRemito: z.number().int(),
    cantidadRecibida: z.number().int(),
    /** Unidades no conformes de la línea; 0 en una conforme. */
    noConformes: z.number().int(),
    /** Lo que dice el remito y no llegó, si la línea es la principal del ítem. */
    faltante: z.number().int(),
    observacion: z.string().nullable(),
    resolucionesPermitidas: z.array(z.enum(ResolucionIncidencia)),
  })
  .meta({ id: 'IncidenciaRecepcion' });
export type IncidenciaDto = z.infer<typeof incidenciaDto>;

export const lineaPorRecibirDto = z
  .object({
    lineaOrdenId: z.number().int(),
    ...variante,
    cantidadSolicitada: z.number().int(),
    /** Unidades conformes o aceptadas de las recepciones registradas. */
    cantidadRecibida: z.number().int(),
    /** Tomada por los remitos registrados. */
    cantidadConsumida: z.number().int(),
    /** Lo que falta consumir sin contar la tolerancia: precarga la cantidad del remito y la recibida. */
    pendiente: z.number().int(),
    /** Lo que un remito puede consumir según la tolerancia de cantidad: la máxima menos la consumida. */
    maximo: z.number().int(),
    /** Tolerancia de cantidad que rige para el producto, en porcentaje. */
    toleranciaPorcentaje: z.number(),
  })
  .meta({ id: 'LineaPorRecibir' });
export type LineaPorRecibirDto = z.infer<typeof lineaPorRecibirDto>;

export const ordenPorRecibirDto = z
  .object({
    id: z.number().int(),
    numeroOrden: z.string(),
    fechaEmision: z.iso.date(),
    fechaEntregaEstimada: z.iso.date(),
    estado: z.enum(EstadoOrdenCompra),
    /** Todas sus líneas: una ya consumida también puede llegar en el remito, y supera la tolerancia de cantidad. */
    lineas: z.array(lineaPorRecibirDto),
  })
  .meta({ id: 'OrdenPorRecibir' });
export type OrdenPorRecibirDto = z.infer<typeof ordenPorRecibirDto>;
