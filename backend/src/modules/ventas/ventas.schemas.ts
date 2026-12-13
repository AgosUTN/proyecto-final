import { z } from 'zod';
import { CondicionIva } from '../../shared/condicion-iva';
import { cuitSchema } from '../../shared/cuit';
import { montoPositivoSchema, montoSchema } from '../../shared/dinero';
import { direccionSchema } from '../../shared/direccion';
import { esquemaPagina } from '../../shared/http/paginacion';
import { porcentajeSchema } from '../../shared/porcentaje';
import { TipoDocumento, TipoDocumentoDestinatario } from '../../shared/tipo-documento';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { NombreMedioPago } from '../medios-pago/medio-pago.entity';
import { EstadoFacturacion, EstadoVenta } from './venta.entity';

/**
 * Canales cuyas ventas registra un vendedor con `POST /api/ventas` (RNS-CAN-02). La venta mayorista tiene su propio
 * registro, y las de la tienda online y Mercado Libre ingresan por integración.
 */
export const CANALES_DE_VENTA_MANUAL = [NombreCanalVenta.MOSTRADOR, NombreCanalVenta.REDES_SOCIALES] as const;

/** Estado de facturación que puede indicarse al registrar la venta; sin indicarlo, rige la propuesta del sistema. */
export const FACTURACION_AL_REGISTRAR = [EstadoFacturacion.PENDIENTE_FACTURACION, EstadoFacturacion.SIN_FACTURAR] as const;

/** Condiciones frente al IVA que llevan factura A y exigen CUIT y razón social (RNS-CMP-05). */
const CONDICIONES_CON_FACTURA_A: readonly CondicionIva[] = [
  CondicionIva.RESPONSABLE_INSCRIPTO,
  CondicionIva.MONOTRIBUTISTA,
];

/** Límites de una venta. */
const LINEAS_MAXIMAS = 100;
const CANTIDAD_MAXIMA = 100_000;
const CUOTAS_MAXIMAS = 36;

const lineaSchema = z
  .object({
    varianteId: z.number().int().positive(),
    cantidad: z.number().int().min(1).max(CANTIDAD_MAXIMA),
    /** Precio puntual por unidad (RNS-ROL-01). Sin indicarlo, rige el precio vigente del producto. */
    precioUnitario: montoPositivoSchema.nullable().default(null),
    /**
     * Porcentaje de descuento que indica quien registra la venta, de 0 a 100: reemplaza al descuento vigente. Sin
     * indicarlo, rige el descuento vigente de la variante para esa cantidad o, si no lo hay, ninguno.
     */
    descuentoAplicado: porcentajeSchema.nullable().default(null),
  })
  .strict();

/** Una variante figura en una sola línea. */
function unaLineaPorVariante(venta: { lineas: { varianteId: number }[] }, ctx: z.RefinementCtx): void {
  const vistas = new Set<number>();
  venta.lineas.forEach((linea, indice) => {
    if (vistas.has(linea.varianteId)) {
      ctx.addIssue({ code: 'invalid_value', values: [], path: ['lineas', indice, 'varianteId'], input: linea.varianteId });
    }
    vistas.add(linea.varianteId);
  });
}

/** Datos del comprador para la factura (decisiones de implementación, VENTA). Todos son opcionales. */
export const receptorSchema = z
  .object({
    /** Con o sin guiones; se guarda con 11 dígitos. */
    cuit: cuitSchema.nullable().default(null),
    razonSocial: z.string().trim().min(1).max(150).nullable().default(null),
    condicionIva: z.enum(CondicionIva).nullable().default(null),
    /** Para el comprador sin CUIT; va junto con su número. */
    tipoDocumento: z.enum(TipoDocumento).nullable().default(null),
    numeroDocumento: z
      .string()
      .trim()
      .min(1)
      .max(20)
      .regex(/^[0-9A-Za-z]+$/)
      .nullable()
      .default(null),
    /** Domicilio comercial. Lo exige la factura a quien no es consumidor final (RG 1415). */
    domicilio: z.string().trim().min(1).max(200).nullable().default(null),
  })
  .strict()
  .superRefine((receptor, ctx) => {
    const requerir = (campo: keyof typeof receptor) =>
      ctx.addIssue({ code: 'invalid_type', expected: 'string', path: [campo], input: null });
    const noPermitir = (campo: keyof typeof receptor) =>
      ctx.addIssue({ code: 'invalid_value', values: [null], path: [campo], input: receptor[campo] });

    // El documento identifica a quien no tiene CUIT: tipo y número van juntos y no se combinan con el CUIT
    if (receptor.tipoDocumento && !receptor.numeroDocumento) requerir('numeroDocumento');
    if (receptor.numeroDocumento && !receptor.tipoDocumento) requerir('tipoDocumento');
    if (receptor.cuit && receptor.numeroDocumento) noPermitir('numeroDocumento');
    // Con CUIT, la condición frente al IVA define la letra de la factura
    if (receptor.cuit && !receptor.condicionIva) requerir('condicionIva');
    // RNS-CMP-05: la factura A requiere CUIT y razón social
    if (receptor.condicionIva && CONDICIONES_CON_FACTURA_A.includes(receptor.condicionIva)) {
      if (!receptor.cuit) requerir('cuit');
      if (!receptor.razonSocial) requerir('razonSocial');
    }
    if (receptor.condicionIva && receptor.condicionIva !== CondicionIva.CONSUMIDOR_FINAL && !receptor.domicilio) {
      requerir('domicilio');
    }
  });
export type ReceptorDto = z.infer<typeof receptorSchema>;

/**
 * Datos de entrega de una venta con envío (CUU12.1). Con ellos la venta lleva pedido; sin ellos, se retira en el local.
 */
export const entregaSchema = z
  .object({
    nombreDestinatario: z.string().trim().min(1).max(150),
    /** Opcional: vacío, nulo o ausente se guarda como nulo. */
    telefonoContacto: z
      .string()
      .trim()
      .max(30)
      .regex(/^[0-9+() -]*$/)
      .nullish()
      .transform((valor) => valor || null),
    direccion: direccionSchema,
    /** Opcionales: los copia el pedido. El tipo y el número del documento se informan juntos (RNS-ENV-06). */
    emailDestinatario: z
      .string()
      .trim()
      .toLowerCase()
      .max(254)
      .pipe(z.union([z.literal(''), z.email()]))
      .nullish()
      .transform((valor) => valor || null),
    tipoDocumento: z
      .enum(TipoDocumentoDestinatario)
      .nullish()
      .transform((valor) => valor ?? null),
    numeroDocumento: z
      .string()
      .trim()
      .max(20)
      .nullish()
      .transform((valor) => valor || null),
  })
  .strict()
  .superRefine((entrega, ctx) => {
    if ((entrega.tipoDocumento === null) === (entrega.numeroDocumento === null)) return;
    const campo = entrega.tipoDocumento === null ? 'tipoDocumento' : 'numeroDocumento';
    ctx.addIssue({ code: 'invalid_type', expected: 'string', path: [campo], input: undefined });
  })
  .meta({ id: 'EntregaAlta' });
export type EntregaDto = z.infer<typeof entregaSchema>;

export const ventaAltaSchema = z
  .object({
    /** RNS-VENTA-02. */
    canal: z.enum(CANALES_DE_VENTA_MANUAL),
    /** RNS-VENTA-03. */
    medioPago: z.enum(NombreMedioPago),
    lineas: z.array(lineaSchema).min(1).max(LINEAS_MAXIMAS),
    /** Envío cobrado al cliente; 0 si la venta no lleva envío o es gratuito (RNS-VENTA-12). */
    totalEnvio: montoSchema.default(0),
    /** Venta con envío: destinatario y dirección de entrega. `null` si se retira en el local. */
    entrega: entregaSchema.nullable().default(null),
    receptor: receptorSchema.nullable().default(null),
    /** Sin indicarlo, el sistema propone el estado según el importe y los datos del receptor. */
    estadoFacturacion: z.enum(FACTURACION_AL_REGISTRAR).optional(),
  })
  .strict()
  .superRefine(unaLineaPorVariante)
  .meta({ id: 'VentaAlta' });
export type VentaAltaDto = z.infer<typeof ventaAltaSchema>;

/** Cuota pactada con el cliente mayorista (RNS-CUO-08). */
const cuotaPactadaSchema = z
  .object({
    importe: montoPositivoSchema,
    /** Fecha sin hora: `2026-12-31`. No puede ser anterior al día de la venta ni al vencimiento de la cuota anterior. */
    fechaVencimiento: z.iso.date(),
    /** La cuota se cobra al registrar la venta, como un anticipo o un pago de contado. */
    pagada: z.boolean().default(false),
  })
  .strict();

/** Venta a un cliente mayorista (CUU7.4). El canal es siempre VENTA_MANUAL_MAYORISTA y el receptor, el cliente. */
export const ventaMayoristaAltaSchema = z
  .object({
    clienteMayoristaId: z.number().int().positive(),
    /** RNS-VENTA-03 y RNS-CUO-03: el de la venta y el de todas sus cuotas. No admite uno que requiere procesamiento. */
    medioPago: z.enum(NombreMedioPago),
    /** RNS-VENTA-09: cada línea admite un precio específico, sin restricción a la lista de precios. */
    lineas: z.array(lineaSchema).min(1).max(LINEAS_MAXIMAS),
    /** RNS-VENTA-15: el envío de una venta mayorista lo define quien la registra. */
    totalEnvio: montoSchema.default(0),
    /**
     * Cuotas pactadas, en orden (RNS-CUO-08). Su suma es el total de la venta (RNS-CUO-02). Sin indicarlas, la venta
     * lleva una sola cuota por el total, con el plazo de pago del cliente (RNS-CLI-04).
     */
    cuotas: z.array(cuotaPactadaSchema).min(1).max(CUOTAS_MAXIMAS).nullable().default(null),
    /** RNS-CLI-03: autorización expresa para registrar una venta que supera el crédito disponible del cliente. */
    autorizaExcesoCredito: z.boolean().default(false),
  })
  .strict()
  .superRefine(unaLineaPorVariante)
  .meta({ id: 'VentaMayoristaAlta' });
export type VentaMayoristaAltaDto = z.infer<typeof ventaMayoristaAltaSchema>;

/**
 * Edición de una venta (decisiones de implementación, VENTA). Reemplaza sus datos por los indicados. En una venta
 * mayorista, el comprador es el cliente y no hay datos de entrega: `receptor` y `entrega` no se consideran.
 */
export const ventaEdicionSchema = z
  .object({
    /** La del detalle con el que se cargó la edición (`version`): si la venta se editó después, se rechaza. */
    version: z.number().int().min(0),
    motivo: z.string().trim().min(1).max(255),
    medioPago: z.enum(NombreMedioPago),
    /**
     * Todas las líneas de la venta: las que se conservan, modificadas o no, y las nuevas. La variante que no figura se
     * quita. En una que se conserva, sin precio o sin descuento rigen los registrados.
     */
    lineas: z.array(lineaSchema).min(1).max(LINEAS_MAXIMAS),
    totalEnvio: montoSchema.default(0),
    entrega: entregaSchema.nullable().default(null),
    receptor: receptorSchema.nullable().default(null),
    /**
     * Solo en una venta mayorista: las cuotas impagas, en orden. Las pagadas no se indican, porque no cambian. Sin
     * indicarlas, se conservan las registradas. Si el nuevo total es menor que lo cobrado, no se consideran.
     */
    cuotas: z.array(cuotaPactadaSchema.omit({ pagada: true })).max(CUOTAS_MAXIMAS).nullable().default(null),
    /** RNS-CLI-03: autorización expresa si la edición aumenta lo que queda a crédito por encima del disponible. */
    autorizaExcesoCredito: z.boolean().default(false),
  })
  .strict()
  .superRefine(unaLineaPorVariante)
  .meta({ id: 'VentaEdicion' });
export type VentaEdicionDto = z.infer<typeof ventaEdicionSchema>;

/** Cuota de una venta: `/api/ventas/:id/cuotas/:cuotaId`. */
export const cuotaParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  cuotaId: z.coerce.number().int().positive(),
});
export type CuotaParamsDto = z.infer<typeof cuotaParamsSchema>;

/** Cobro de una cuota (CUU7.5). Un monto menor que el saldo de la cuota es un cobro parcial. */
export const cobroCuotaSchema = z
  .object({
    monto: montoPositivoSchema,
    /** Los cobros con tarjeta no se registran en la cuenta corriente. */
    medioPago: z.enum([NombreMedioPago.EFECTIVO, NombreMedioPago.TRANSFERENCIA]),
    /** Número de la transferencia u otro dato que figura en el recibo. */
    referencia: z.string().trim().min(1).max(100).nullable().default(null),
  })
  .strict()
  .meta({ id: 'CuotaCobro' });
export type CobroCuotaDto = z.infer<typeof cobroCuotaSchema>;

/** Otro medio de pago para una venta pendiente cuyo cobro fue rechazado (CUU1.2, camino 2.a). */
/** Línea por la que se consulta el descuento vigente. Sin precio, rige el precio vigente del producto. */
export const descuentoVigenteQuerySchema = z.object({
  varianteId: z.coerce.number().int().positive(),
  cantidad: z.coerce.number().int().min(1).max(CANTIDAD_MAXIMA),
  precioUnitario: z.coerce.number().pipe(montoPositivoSchema).optional(),
});
export type DescuentoVigenteQueryDto = z.infer<typeof descuentoVigenteQuerySchema>;

/** Vendedores del filtro del historial: búsqueda (`q`) por nombre de usuario. */
export const vendedorPaginaSchema = esquemaPagina({ ordenables: ['nombreUsuario', 'id'] });
export type VendedorPaginaDto = z.infer<typeof vendedorPaginaSchema>;

export const cambioMedioPagoSchema = z
  .object({ medioPago: z.enum(NombreMedioPago) })
  .strict()
  .meta({ id: 'VentaCambioMedioPago' });
export type CambioMedioPagoDto = z.infer<typeof cambioMedioPagoSchema>;

/** Instante ISO 8601 con zona horaria: el frontend envía el inicio del día en la zona de Argentina. */
const instante = z.iso.datetime({ offset: true }).pipe(z.coerce.date()).optional();

export const ventaPaginaSchema = esquemaPagina({
  ordenables: ['fecha', 'total', 'id'],
  filtros: {
    estado: z.enum(EstadoVenta).optional(),
    estadoFacturacion: z.enum(EstadoFacturacion).optional(),
    canal: z.enum(NombreCanalVenta).optional(),
    medioPago: z.enum(NombreMedioPago).optional(),
    vendedorId: z.coerce.number().int().positive().optional(),
    clienteMayoristaId: z.coerce.number().int().positive().optional(),
    /** Ventas desde este instante, inclusive. */
    desde: instante,
    /** Ventas anteriores a este instante, sin incluirlo. */
    hasta: instante,
  },
})
  // Lo más reciente primero, salvo que se pida otra dirección
  .extend({ direccion: z.enum(['asc', 'desc']).default('desc') })
  .refine((query) => !query.desde || !query.hasta || query.desde < query.hasta, { path: ['hasta'] });
export type VentaPaginaDto = z.infer<typeof ventaPaginaSchema>;
