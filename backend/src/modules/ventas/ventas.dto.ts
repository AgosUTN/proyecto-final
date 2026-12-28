import { z } from 'zod';
import { CondicionIva } from '../../shared/condicion-iva';
import { direccionDto } from '../../shared/direccion';
import { TipoDocumento, TipoDocumentoDestinatario } from '../../shared/tipo-documento';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { LetraComprobante, TipoAutorizacion, TipoComprobante } from '../comprobantes/comprobante.entity';
import { ClaseNotaCredito, FormaReintegro, MotivoNotaCredito } from '../comprobantes/nota-credito.entity';
import { NombreMedioPago } from '../medios-pago/medio-pago.entity';
import { reciboFilaDto } from '../recibos/recibos.dto';
import { EstadoLineaVenta } from './linea-venta.entity';
import { EstadoFacturacion, EstadoVenta } from './venta.entity';
import { MotivoNoEditable } from './ventas-edicion.reglas';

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
    /** Motivo del último rechazo de ARCA al emitir su factura; `null` si no lo hubo o si ya se facturó. */
    motivoRechazoFactura: z.string().nullable(),
  })
  .meta({ id: 'VentaFila' });
export type VentaFilaDto = z.infer<typeof ventaFilaDto>;

/** Usuario que registró al menos una venta: opción del filtro por vendedor del historial. */
export const vendedorDto = z
  .object({
    id: z.number().int(),
    nombreUsuario: z.string(),
  })
  .meta({ id: 'Vendedor' });
export type VendedorDto = z.infer<typeof vendedorDto>;

/** Descuento vigente de una línea: la promoción que rige para la variante y la cantidad consultadas. */
export const descuentoVigenteDto = z
  .object({
    varianteId: z.number().int(),
    cantidad: z.number().int(),
    /** `null` si ninguna promoción alcanza a la línea. */
    descuento: z
      .object({
        nombre: z.string(),
        /** Porcentaje de la línea, de 0 a 100. */
        porcentaje: z.number(),
      })
      .nullable(),
  })
  .meta({ id: 'DescuentoVigente' });
export type DescuentoVigenteDto = z.infer<typeof descuentoVigenteDto>;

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
    /** Unidades que el cliente devolvió, acreditadas con una nota de crédito. */
    cantidadDevuelta: z.number().int(),
  })
  .meta({ id: 'LineaVenta' });

export const cuotaDto = z
  .object({
    id: z.number().int(),
    numeroCuota: z.number().int(),
    importe: z.number(),
    /** Lo cobrado de la cuota: su importe si está pagada, o la suma de sus cobros parciales (CUU7.5). */
    importeCobrado: z.number(),
    /** Lo que descontaron de la cuota las notas de crédito de la venta. */
    importeAcreditado: z.number(),
    /** Lo que resta cobrar: 0 si está pagada. */
    saldo: z.number(),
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
    /** Domicilio comercial. */
    domicilio: z.string().nullable(),
  })
  .meta({ id: 'ReceptorVenta' });

/** Plazo en el que el comprador de una venta a distancia puede arrepentirse (Ley 24.240, artículo 34). */
export const arrepentimientoDto = z
  .object({
    /** Días corridos desde la entrega. */
    dias: z.number().int(),
    /** Último día del plazo; `null` si todavía no se conoce la fecha de la entrega. */
    hasta: z.iso.date().nullable(),
    vigente: z.boolean(),
  })
  .meta({ id: 'Arrepentimiento' });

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
    /** Código que otorgó ARCA al autorizar el comprobante. */
    codigoAutorizacion: z.string().nullable(),
    /** Motivo con el que ARCA rechazó la autorización de un comprobante que sigue pendiente. */
    motivoRechazoAutorizacion: z.string().nullable(),
    /** Solo en las notas: el comprobante al que se asocian. */
    comprobanteOriginalId: z.number().int().nullable(),
    /** Lo que resta acreditar de la factura o del ticket; `null` en las notas. */
    saldo: z.number().nullable(),
    /** Lo que acredita una nota parcial; `null` en los demás, incluida la nota por la cancelación de la venta. */
    notaCredito: z
      .object({
        clase: z.enum(ClaseNotaCredito),
        motivo: z.enum(MotivoNotaCredito),
        detalle: z.string().nullable(),
        /** Nombre de usuario de quien la emitió. */
        usuario: z.string(),
        /** Lo que se devuelve al cliente: el total menos lo descontado de sus cuotas. */
        importeReintegro: z.number(),
        formaReintegro: z.enum(FormaReintegro).nullable(),
        /** `null` si no hay un importe que devolver o si el reintegro está pendiente. */
        fechaReintegro: z.iso.datetime().nullable(),
        /** El procesador de pagos no concretó el reintegro, que debe resolverse. */
        reintegroPendiente: z.boolean(),
      })
      .nullable(),
  })
  .meta({ id: 'ComprobanteDeVenta' });

/** Datos de entrega de una venta con envío. */
export const entregaDto = z
  .object({
    nombreDestinatario: z.string(),
    telefonoContacto: z.string().nullable(),
    direccion: direccionDto,
    emailDestinatario: z.string().nullable(),
    tipoDocumento: z.enum(TipoDocumentoDestinatario).nullable(),
    numeroDocumento: z.string().nullable(),
  })
  .meta({ id: 'EntregaDeVenta' });

/** Cobro en proceso de una venta pendiente. */
export const cobroDto = z
  .object({
    /** Código QR que escanea el comprador: imagen PNG en una URL de datos. `null` si el cobro no tiene uno. */
    qr: z.string().nullable(),
    /** Momento en que vence el cobro sin pagar (ISO 8601, UTC). */
    vencimiento: z.iso.datetime().nullable(),
  })
  .meta({ id: 'CobroEnProceso' });

/** Si la venta admite una edición, además del permiso `ventas:editar` (decisiones de implementación, VENTA). */
export const edicionPosibleDto = z
  .object({
    editable: z.boolean(),
    /** Por qué no se edita; `null` si es editable. */
    motivo: z.enum(MotivoNoEditable).nullable(),
    /** Hasta cuándo se edita una venta cobrada; `null` en una venta pendiente, que no tiene plazo, o no editable. */
    hasta: z.iso.datetime().nullable(),
  })
  .meta({ id: 'EdicionPosible' });

/** Edición de una venta, con los datos que modificó. */
export const edicionVentaDto = z
  .object({
    id: z.number().int(),
    fecha: z.iso.datetime(),
    /** Nombre de usuario de quien la hizo. */
    usuario: z.string(),
    motivo: z.string(),
    totalAnterior: z.number(),
    totalNuevo: z.number(),
    cambios: z.array(
      z.object({
        /** Nombre del dato: «Medio de pago», «Cantidad». */
        dato: z.string(),
        /** Producto al que corresponde, con sus atributos; `null` en los datos de la venta. */
        detalle: z.string().nullable(),
        /** Valor anterior, escrito como se muestra; `null` si no tenía. */
        anterior: z.string().nullable(),
        nuevo: z.string().nullable(),
      }),
    ),
  })
  .meta({ id: 'EdicionVenta' });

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
    /** Datos del cobro en proceso, para que el comprador lo pague; `null` si no hay uno. */
    cobro: cobroDto.nullable(),
    receptor: receptorDto,
    /** Destinatario y dirección de una venta con envío; `null` si se retira en el local o no lleva pedido. */
    entrega: entregaDto.nullable(),
    /** `null` si la venta no es a distancia. */
    arrepentimiento: arrepentimientoDto.nullable(),
    clienteMayoristaId: z.number().int().nullable(),
    lineas: z.array(lineaVentaDto),
    cuotas: z.array(cuotaDto),
    /** Ticket, factura y notas de la venta, del primero al último emitido (RNS-CMP-01). */
    comprobantes: z.array(comprobanteDeVentaDto),
    /** Lo cobrado de la venta, aunque una edición haya modificado su total. */
    cobrado: z.number(),
    /** Lo que se devolvió al cliente por las notas de crédito parciales. */
    reintegrado: z.number(),
    /** Lo que resta cobrar (positivo) o devolver (negativo) por una edición posterior al cobro; 0 si no hay diferencia. */
    diferenciaDeCobro: z.number(),
    /** Cantidad de ediciones de la venta: se envía al editarla, para no pisar otra edición. */
    version: z.number().int(),
    edicion: edicionPosibleDto,
    /** Ediciones de la venta, de la última a la primera. */
    ediciones: z.array(edicionVentaDto),
  })
  .meta({ id: 'VentaDetalle' });
export type VentaDetalleDto = z.infer<typeof ventaDetalleDto>;

/** Venta con la cuota actualizada y el recibo de su cobro. */
export const cuotaCobradaDto = ventaDetalleDto.extend({ recibo: reciboFilaDto }).meta({ id: 'CuotaCobrada' });

/** Cuota impaga de un cliente mayorista, con su venta. */
export const cuotaPendienteDto = cuotaDto
  .omit({ fechaPago: true })
  .extend({
    ventaId: z.number().int(),
    /** Número de la venta: `V-00412`. */
    venta: z.string(),
    /** Cantidad de cuotas de la venta. */
    cuotasDeLaVenta: z.number().int(),
  })
  .meta({ id: 'CuotaPendiente' });

/** Situación de un cliente mayorista frente a su crédito (CUU7.2 y CUU7.3). Todo se calcula al consultarlo. */
export const cuentaCorrienteDto = z
  .object({
    clienteMayoristaId: z.number().int(),
    razonSocial: z.string(),
    cuit: z.string(),
    activo: z.boolean(),
    /** `null` en un cliente cargado antes de que existiera el atributo: sin ella no se le registran ventas. */
    condicionIva: z.enum(CondicionIva).nullable(),
    /** Días del plazo de pago por defecto (RNS-CLI-04); 0 indica pago de contado. */
    plazoPagoDefault: z.number().int(),
    /** RNS-CLI-03. Cero indica que el cliente no opera a crédito. */
    limiteCredito: z.number(),
    /** RNS-CLI-07: saldo de las cuotas impagas de sus ventas no canceladas. */
    deuda: z.number(),
    /** Límite menos deuda; 0 si la deuda lo alcanza o lo supera. */
    creditoDisponible: z.number(),
    /** RNS-CLI-05: tiene al menos una cuota vencida sin pagar y no puede comprar. */
    suspendido: z.boolean(),
    /** Cuotas impagas, de la que vence primero a la que vence última. */
    cuotasPendientes: z.array(cuotaPendienteDto),
  })
  .meta({ id: 'CuentaCorrienteMayorista' });
export type CuentaCorrienteDto = z.infer<typeof cuentaCorrienteDto>;
