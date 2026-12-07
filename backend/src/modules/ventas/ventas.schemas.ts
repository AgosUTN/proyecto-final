import { z } from 'zod';
import { CondicionIva } from '../../shared/condicion-iva';
import { cuitSchema } from '../../shared/cuit';
import { montoPositivoSchema, montoSchema } from '../../shared/dinero';
import { esquemaPagina } from '../../shared/http/paginacion';
import { porcentajeSchema } from '../../shared/porcentaje';
import { TipoDocumento } from '../../shared/tipo-documento';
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

const lineaSchema = z
  .object({
    varianteId: z.number().int().positive(),
    cantidad: z.number().int().min(1).max(CANTIDAD_MAXIMA),
    /** Precio puntual por unidad (RNS-ROL-01). Sin indicarlo, rige el precio vigente del producto. */
    precioUnitario: montoPositivoSchema.nullable().default(null),
    /** Porcentaje de descuento, de 0 a 100. */
    descuentoAplicado: porcentajeSchema.default(0),
  })
  .strict();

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
  });
export type ReceptorDto = z.infer<typeof receptorSchema>;

export const ventaAltaSchema = z
  .object({
    /** RNS-VENTA-02. */
    canal: z.enum(CANALES_DE_VENTA_MANUAL),
    /** RNS-VENTA-03. */
    medioPago: z.enum(NombreMedioPago),
    lineas: z.array(lineaSchema).min(1).max(LINEAS_MAXIMAS),
    /** Envío cobrado al cliente; 0 si la venta no lleva envío o es gratuito (RNS-VENTA-12). */
    totalEnvio: montoSchema.default(0),
    receptor: receptorSchema.nullable().default(null),
    /** Sin indicarlo, el sistema propone el estado según el importe y los datos del receptor. */
    estadoFacturacion: z.enum(FACTURACION_AL_REGISTRAR).optional(),
  })
  .strict()
  .superRefine((venta, ctx) => {
    // Una variante figura en una sola línea
    const vistas = new Set<number>();
    venta.lineas.forEach((linea, indice) => {
      if (vistas.has(linea.varianteId)) {
        ctx.addIssue({ code: 'invalid_value', values: [], path: ['lineas', indice, 'varianteId'], input: linea.varianteId });
      }
      vistas.add(linea.varianteId);
    });
  })
  .meta({ id: 'VentaAlta' });
export type VentaAltaDto = z.infer<typeof ventaAltaSchema>;

/** Otro medio de pago para una venta pendiente cuyo cobro fue rechazado (CUU1.2, camino 2.a). */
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
