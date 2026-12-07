import { z } from 'zod';
import { CondicionIva } from '../../shared/condicion-iva';
import { TipoDocumento } from '../../shared/tipo-documento';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { LetraComprobante, TipoAutorizacion, TipoComprobante } from '../comprobantes/comprobante.entity';
import { NombreMedioPago } from '../medios-pago/medio-pago.entity';
import { EstadoLineaVenta } from './linea-venta.entity';
import { EstadoFacturacion, EstadoVenta } from './venta.entity';

export const ventaFilaDto = z
  .object({
    id: z.number().int(),
    /** Número con el que se muestra la venta: `V-00412` (decisiones de implementación, VENTA). */
    numero: z.string(),
    /** Fecha y hora de la venta (ISO 8601, UTC). */
    fecha: z.iso.datetime(),
    estado: z.enum(EstadoVenta),
    estadoFacturacion: z.enum(EstadoFacturacion),
    canal: z.enum(NombreCanalVenta),
    medioPago: z.enum(NombreMedioPago),
    /** Total cobrado. */
    totalNeto: z.number(),
    /** Unidades vendidas, sumando todas las líneas. */
    unidades: z.number().int(),
    /** Nombre de usuario de quien la registró; `null` en las ventas automáticas (RNS-VENTA-06). */
    vendedor: z.string().nullable(),
    /** Razón social del cliente mayorista o del receptor informado; `null` en la venta a un consumidor sin datos. */
    cliente: z.string().nullable(),
  })
  .meta({ id: 'VentaFila' });
export type VentaFilaDto = z.infer<typeof ventaFilaDto>;

export const lineaVentaDto = z
  .object({
    id: z.number().int(),
    varianteId: z.number().int(),
    productoId: z.number().int(),
    producto: z.string(),
    codigoSku: z.string(),
    color: z.string().nullable(),
    material: z.string().nullable(),
    tamanio: z.string().nullable(),
    cantidad: z.number().int(),
    /** Precio cobrado por unidad (RNS-VENTA-10). */
    precioUnitarioVendido: z.number(),
    /** Porcentaje de descuento, de 0 a 100. */
    descuentoAplicado: z.number(),
    /** Precio por cantidad menos el descuento (RNS-VENTA-11). */
    subtotal: z.number(),
    /** Porcentaje de IVA aplicado, congelado al registrar la venta. */
    alicuotaIva: z.number(),
    estado: z.enum(EstadoLineaVenta),
  })
  .meta({ id: 'LineaVenta' });

export const cuotaDto = z
  .object({
    id: z.number().int(),
    numeroCuota: z.number().int(),
    importe: z.number(),
    /** Fecha sin hora: `2026-12-06`. */
    fechaVencimiento: z.iso.date(),
    /** Fecha y hora del pago (ISO 8601, UTC); `null` si está impaga (RNS-CUO-04). */
    fechaPago: z.iso.datetime().nullable(),
    /** Impaga y con el vencimiento anterior al día de hoy (RNS-CUO-04). */
    vencida: z.boolean(),
  })
  .meta({ id: 'Cuota' });

export const receptorDto = z
  .object({
    cuit: z.string().nullable(),
    razonSocial: z.string().nullable(),
    condicionIva: z.enum(CondicionIva).nullable(),
    tipoDocumento: z.enum(TipoDocumento).nullable(),
    numeroDocumento: z.string().nullable(),
  })
  .meta({ id: 'ReceptorVenta' });

/** Comprobante de la venta, para mostrarlo y descargar su archivo (`GET /api/comprobantes/:id/archivo`). */
export const comprobanteDeVentaDto = z
  .object({
    id: z.number().int(),
    tipo: z.enum(TipoComprobante),
    letra: z.enum(LetraComprobante),
    /** Punto de venta y número: `00001-00000012`. */
    numeroCompleto: z.string(),
    /** Denominación completa: «Factura B 00001-00000012». */
    denominacion: z.string(),
    fechaEmision: z.iso.datetime(),
    importeTotal: z.number(),
    tipoAutorizacion: z.enum(TipoAutorizacion).nullable(),
    /** Solo en las notas: el comprobante al que se asocian. */
    comprobanteOriginalId: z.number().int().nullable(),
  })
  .meta({ id: 'ComprobanteDeVenta' });

export const ventaDetalleDto = ventaFilaDto
  .extend({
    /** Suma de precio por cantidad de las líneas (RNS-VENTA-14). */
    totalBruto: z.number(),
    totalDescuentos: z.number(),
    /** IVA de la venta: sumado al total o contenido en los precios, según `preciosIncluyenIva`. */
    totalImpuestos: z.number(),
    totalEnvio: z.number(),
    /** Si el IVA está contenido en el total (verdadero) o se sumó a él (decisiones de implementación, VENTA). */
    preciosIncluyenIva: z.boolean(),
    /** La venta está pendiente y su cobro espera la respuesta del procesador de pagos. */
    cobroEnProceso: z.boolean(),
    receptor: receptorDto,
    clienteMayoristaId: z.number().int().nullable(),
    lineas: z.array(lineaVentaDto),
    cuotas: z.array(cuotaDto),
    /** Ticket, factura y notas de la venta, del primero al último emitido (RNS-CMP-01). */
    comprobantes: z.array(comprobanteDeVentaDto),
  })
  .meta({ id: 'VentaDetalle' });
export type VentaDetalleDto = z.infer<typeof ventaDetalleDto>;
