import { z } from 'zod';
import { Provincia, direccionDto } from '../../shared/direccion';
import { TipoDocumentoDestinatario } from '../../shared/tipo-documento';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { EstadoVenta } from '../ventas/venta.entity';
import { EstadoPedido, OperadorLogistico } from './pedido.entity';

export const pedidoFilaDto = z
  .object({
    id: z.number().int(),
    ventaId: z.number().int(),
    /** Número de la venta: `V-00412`. */
    venta: z.string(),
    canal: z.enum(NombreCanalVenta),
    fechaVenta: z.iso.datetime(),
    nombreDestinatario: z.string(),
    localidad: z.string(),
    provincia: z.enum(Provincia),
    estado: z.enum(EstadoPedido),
    /** Día calendario de Argentina (`AAAA-MM-DD`). */
    fechaEntregaEstimada: z.iso.date(),
    /** La fecha estimada ya pasó y el pedido no se entregó ni se canceló. */
    demorado: z.boolean(),
    operadorLogistico: z.enum(OperadorLogistico).nullable(),
    bultos: z.number().int(),
    unidades: z.number().int(),
  })
  .meta({ id: 'PedidoFila' });
export type PedidoFilaDto = z.infer<typeof pedidoFilaDto>;

export const bultoDto = z
  .object({
    id: z.number().int(),
    pesoKg: z.number(),
    largoCm: z.number(),
    anchoCm: z.number(),
    altoCm: z.number(),
    valorDeclarado: z.number(),
    codigoSeguimiento: z.string().nullable(),
    etiquetaUrl: z.string().nullable(),
  })
  .meta({ id: 'Bulto' });

export const lineaPedidoDto = z
  .object({
    varianteId: z.number().int(),
    producto: z.string(),
    codigoSku: z.string(),
    color: z.string().nullable(),
    material: z.string().nullable(),
    tamanio: z.string().nullable(),
    cantidad: z.number().int(),
    subtotal: z.number(),
  })
  .meta({ id: 'LineaPedido' });

export const pedidoDetalleDto = pedidoFilaDto
  .extend({
    estadoVenta: z.enum(EstadoVenta),
    direccionDestino: direccionDto,
    telefonoContacto: z.string().nullable(),
    emailDestinatario: z.string().nullable(),
    tipoDocumento: z.enum(TipoDocumentoDestinatario).nullable(),
    numeroDocumento: z.string().nullable(),
    observaciones: z.string().nullable(),
    codigoSeguimiento: z.string().nullable(),
    costoEnvioOperador: z.number().nullable(),
    /** Importe del envío que pagó el comprador. */
    totalEnvio: z.number(),
    fechaFinPreparacion: z.iso.datetime().nullable(),
    fechaDespacho: z.iso.datetime().nullable(),
    fechaEntrega: z.iso.datetime().nullable(),
    /** «Empleado_Despacho»: quien confirmó la preparación (RNS-ENV-07). */
    preparadoPor: z.string().nullable(),
    /** Suma de los subtotales de las líneas: tope de los valores declarados (RNS-ENV-09). */
    valorLineas: z.number(),
    lineas: z.array(lineaPedidoDto),
    detalleBultos: z.array(bultoDto),
  })
  .meta({ id: 'PedidoDetalle' });
export type PedidoDetalleDto = z.infer<typeof pedidoDetalleDto>;

/** Bulto que propone la preparación (RNS-ENV-15). Un dato sin valor en el catálogo queda vacío. */
export const bultoPropuestoDto = z
  .object({
    pesoKg: z.number().nullable(),
    largoCm: z.number().nullable(),
    anchoCm: z.number().nullable(),
    altoCm: z.number().nullable(),
    valorDeclarado: z.number(),
  })
  .meta({ id: 'BultoPropuesto' });
export type BultoPropuestoDto = z.infer<typeof bultoPropuestoDto>;
