import { z } from 'zod';
import { compromisoPagoFilaDto } from '../compromisos-pago/compromisos-pago.dto';
import { condicionPagoFilaDto } from '../condiciones-pago/condiciones-pago.dto';
import { EstadoOrdenCompra } from '../ordenes-compra/orden-compra.entity';
import { TipoProducto } from '../productos/producto.entity';
import { varianteResumen } from '../productos/variante-resumen';
import { EstadoProducto } from '../recepciones/linea-recepcion.entity';
import { recepcionReferenciaDto } from '../recepciones/recepcion-referencia';
import {
  EstadoComprobanteProveedor,
  ImpedimentoAnulacion,
  LetraComprobanteProveedor,
  TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';
import { comprobanteReferenciaDto } from './comprobante-referencia';
import { CoberturaLineaFactura } from './comprobantes-proveedor.grupos';

/** Órdenes, remitos y facturas que nombra un comprobante. */
export const ordenDeComprobanteDto = z
  .object({
    id: z.number().int(),
    /** `OC-2026-0001`. */
    numeroOrden: z.string(),
    estado: z.enum(EstadoOrdenCompra),
  })
  .meta({ id: 'OrdenDeComprobanteProveedor' });
export type OrdenDeComprobanteDto = z.infer<typeof ordenDeComprobanteDto>;

/** Plan de pago que copia la factura. */
const plan = {
  cantidadCuotas: z.number().int(),
  diasPrimeraCuota: z.number().int(),
  diasEntreCuotas: z.number().int(),
};

export const comprobanteProveedorFilaDto = comprobanteReferenciaDto
  .extend({
    proveedorId: z.number().int(),
    proveedor: z.string(),
    /** Orden de sus líneas; nula en un comprobante sin orden. */
    orden: ordenDeComprobanteDto.nullable(),
    importeTotal: z.number(),
  })
  .meta({ id: 'ComprobanteProveedorFila' });
export type ComprobanteProveedorFilaDto = z.infer<typeof comprobanteProveedorFilaDto>;

export const imputacionLineaDto = z
  .object({
    /** Lo facturado menos las notas de crédito por unidades facturadas de más. */
    facturado: z.number().int(),
    /** Unidades de los remitos asociados que corresponden a la línea; nulo en un servicio, que no tiene remito. */
    remitos: z.number().int().nullable(),
    /** Facturado menos lo de los remitos. */
    diferencia: z.number().int(),
    cobertura: z.enum(CoberturaLineaFactura),
  })
  .meta({ id: 'ImputacionLineaComprobante' });
export type ImputacionLineaDto = z.infer<typeof imputacionLineaDto>;

export const lineaComprobanteProveedorDto = z
  .object({
    id: z.number().int(),
    lineaOrdenId: z.number().int().nullable(),
    ...varianteResumen,
    tipo: z.enum(TipoProducto),
    /** 0 en una línea de nota de crédito que ajusta solo el importe. */
    cantidad: z.number().int(),
    precioUnitario: z.number(),
    subtotal: z.number(),
    /** Precio de la línea de orden; nulo sin línea de orden. */
    precioOrden: z.number().nullable(),
    /** Diferencia del precio contra el de la orden, en porcentaje con dos decimales. */
    desvioPrecio: z.number().nullable(),
    /** Unidades de la línea de factura con notas de crédito vigentes; 0 en una nota de crédito. */
    cantidadAcreditada: z.number().int(),
    /** Incidencia del remito que cubre una línea de nota de crédito. */
    incidencia: z
      .object({
        lineaRecepcionId: z.number().int(),
        recepcionId: z.number().int(),
        numeroRemito: z.string(),
      })
      .nullable(),
    /** Cómo se imputa contra los remitos. Solo en las facturas no anuladas. */
    imputacion: imputacionLineaDto.nullable(),
  })
  .meta({ id: 'LineaComprobanteProveedor' });
export type LineaComprobanteProveedorDto = z.infer<typeof lineaComprobanteProveedorDto>;

/** Incidencia de un remito de la factura que espera la nota de crédito del proveedor. */
export const incidenciaPorAcreditarDto = z
  .object({
    lineaRecepcionId: z.number().int(),
    recepcionId: z.number().int(),
    numeroRemito: z.string(),
    /** Línea de la factura que tiene que acreditarse. */
    lineaFacturaId: z.number().int(),
    codigoSku: z.string(),
    producto: z.string(),
    estadoProducto: z.enum(EstadoProducto),
    /** Unidades no conformes más el faltante que alcanza la incidencia. */
    unidades: z.number().int(),
  })
  .meta({ id: 'IncidenciaPorAcreditar' });
export type IncidenciaPorAcreditarDto = z.infer<typeof incidenciaPorAcreditarDto>;

export const notaDeFacturaDto = comprobanteReferenciaDto
  .extend({ importeTotal: z.number() })
  .meta({ id: 'NotaDeFacturaProveedor' });

export const comprobanteProveedorDetalleDto = comprobanteProveedorFilaDto
  .extend({
    letra: z.enum(LetraComprobanteProveedor),
    puntoVenta: z.number().int(),
    numero: z.number().int(),
    /** CUIT del proveedor, con 11 dígitos. */
    cuitProveedor: z.string(),
    cae: z.string().nullable(),
    fechaVencimientoCae: z.iso.date().nullable(),
    importeNeto: z.number(),
    importeIva: z.number(),
    importeExento: z.number(),
    importePercepciones: z.number(),
    /** Quien registró el comprobante. */
    registrador: z.string(),
    /** Fecha y hora del registro (ISO 8601, UTC). */
    fechaRegistro: z.iso.datetime(),
    /** De la tolerancia superada; nulos si no superó ninguna. */
    aprobador: z.string().nullable(),
    fechaAprobacion: z.iso.datetime().nullable(),
    motivoAprobacion: z.string().nullable(),
    /** Si tiene el comprobante escaneado, que se adjunta una sola vez. */
    tieneArchivo: z.boolean(),
    /** Si la factura llegó antes que el remito y consumió la orden. */
    consumeOrden: z.boolean(),
    /** Remitos asociados con la factura. */
    recepciones: z.array(recepcionReferenciaDto),
    /** Plan de pago copiado de la orden o de la condición elegida; nulo en una nota de crédito. */
    condicion: z
      .object({ id: z.number().int(), nombre: z.string(), ...plan, tasaInteresMoraAnual: z.number() })
      .nullable(),
    /** Factura que acredita una nota de crédito. */
    facturaOriginal: comprobanteReferenciaDto.nullable(),
    /** Notas de crédito de la factura, también las anuladas. */
    notasCredito: z.array(notaDeFacturaDto),
    /** Importe que todavía admite notas de crédito; 0 en una nota o en una factura anulada. */
    importeAcreditable: z.number(),
    lineas: z.array(lineaComprobanteProveedorDto),
    /** Cuotas que la factura generó al imputarse, en orden. */
    compromisos: z.array(compromisoPagoFilaDto),
    /** Si puede anularse; `impedimentoAnulacion` informa por qué no, salvo que ya esté anulado. */
    anulable: z.boolean(),
    impedimentoAnulacion: z.enum(ImpedimentoAnulacion).nullable(),
    /** Incidencias de sus remitos que esperan una nota de crédito. */
    incidenciasPorAcreditar: z.array(incidenciaPorAcreditarDto),
  })
  .meta({ id: 'ComprobanteProveedorDetalle' });
export type ComprobanteProveedorDetalleDto = z.infer<typeof comprobanteProveedorDetalleDto>;

/** Lo que la orden define para la factura: su condición de pago, que se copia, y la tasa de mora. */
export const ordenDeFacturaDto = ordenDeComprobanteDto
  .extend({
    fechaEmision: z.iso.date(),
    condicionPagoId: z.number().int(),
    condicionPago: z.string(),
    ...plan,
    tasaInteresMoraAnual: z.number(),
  })
  .meta({ id: 'OrdenDeFacturaProveedor' });
export type OrdenDeFacturaDto = z.infer<typeof ordenDeFacturaDto>;

export const lineaPorFacturarDto = z
  .object({
    /** Nula en un ítem de remito que no figura en ninguna orden. */
    lineaOrdenId: z.number().int().nullable(),
    ...varianteResumen,
    /** Precarga la cantidad: lo que falta consumir de la orden, sin tolerancia, o lo que el remito tiene sin factura. */
    pendiente: z.number().int(),
    /** Máximo según la tolerancia de cantidad, en la factura que consume la orden; nulo contra un remito. */
    maximo: z.number().int().nullable(),
    /** Precio de la línea de orden, que precarga el de la factura; nulo sin línea de orden. */
    precioUnitario: z.number().nullable(),
    /** Precio máximo según la tolerancia; nulo sin línea de orden. */
    precioMaximo: z.number().nullable(),
  })
  .meta({ id: 'LineaPorFacturar' });
export type LineaPorFacturarDto = z.infer<typeof lineaPorFacturarDto>;

export const ordenPorFacturarDto = ordenDeFacturaDto
  .extend({
    /** Una orden es de bienes o de servicios. */
    tipo: z.enum(TipoProducto),
    lineas: z.array(lineaPorFacturarDto),
  })
  .meta({ id: 'OrdenPorFacturar' });
export type OrdenPorFacturarDto = z.infer<typeof ordenPorFacturarDto>;

export const remitoPorFacturarDto = recepcionReferenciaDto
  .extend({
    /** Órdenes de sus ítems. Una factura corresponde a una sola. */
    ordenes: z.array(ordenDeFacturaDto),
    /** Ítems con cantidad sin factura, cada uno con su orden. */
    lineas: z.array(lineaPorFacturarDto.extend({ ordenId: z.number().int().nullable() }).meta({ id: 'ItemPorFacturar' })),
  })
  .meta({ id: 'RemitoPorFacturar' });
export type RemitoPorFacturarDto = z.infer<typeof remitoPorFacturarDto>;

/** Lo que el formulario propone según el proveedor. */
export const propuestaFacturaDto = z
  .object({
    /** Según la condición tributaria del proveedor y la del negocio. Puede cambiarse. */
    letra: z.enum(LetraComprobanteProveedor),
    /** Tolerancia total de las compras, en porcentaje. */
    toleranciaTotal: z.number(),
    /** Tasa de mora del proveedor, que copia una factura sin orden. */
    tasaInteresMoraAnual: z.number(),
    /** Condición habitual del proveedor si está activa, para una factura sin orden. */
    condicionPago: condicionPagoFilaDto.nullable(),
  })
  .meta({ id: 'PropuestaFacturaProveedor' });
export type PropuestaFacturaDto = z.infer<typeof propuestaFacturaDto>;
