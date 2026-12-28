import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ApiError } from '../../shared/http/api-error';
import { logger } from '../../shared/logger';
import {
  crearClienteMercadoPago,
  errorInformado,
  MercadoPagoNoDisponible,
  type RespuestaMercadoPago,
} from './mercado-pago.cliente';
import { ERRORES } from './pagos.errors';
import { EstadoCobro, type Cobro, type ProcesadorPagos, type Reintegro, type SolicitudCobro } from './procesador-pagos';

/** Minutos en los que vence un cobro sin pagar (decisiones de implementación, D04). */
const MINUTOS_DE_VIGENCIA = 10;

/** Largo máximo de `external_reference`. */
const LARGO_DE_LA_REFERENCIA_EXTERNA = 64;

/** Prefijo de los identificadores de las orders. Una referencia de otro procesador no se consulta. */
const PREFIJO_DE_ORDER = 'ORD';

/**
 * Estados definitivos de una order. `refunded` es el reembolso total: el cobro quedó sin efecto, igual que uno
 * rechazado; con un reembolso parcial la order sigue en `processed`. Un estado que no figura acá no es definitivo.
 */
const ESTADOS: Readonly<Record<string, EstadoCobro>> = {
  processed: EstadoCobro.APROBADO,
  expired: EstadoCobro.RECHAZADO,
  canceled: EstadoCobro.RECHAZADO,
  failed: EstadoCobro.RECHAZADO,
  refunded: EstadoCobro.RECHAZADO,
};

/**
 * Respuestas con las que Mercado Pago no admite un reembolso: datos, estado de la order, plazo, monto o dinero
 * insuficiente en la cuenta. Las demás son fallas del servicio o de la configuración.
 */
const RECHAZOS_DE_REEMBOLSO: ReadonlySet<number> = new Set([400, 402, 409, 422, 425, 428]);

/** Los importes llegan como texto, `"50.00"` o `"50"`, y se leen en centavos. */
const importeSchema = z.coerce.number().transform((monto) => Math.round(monto * 100));

const reembolsoSchema = z.object({ id: z.string(), amount: importeSchema, status: z.string() });

/** Lo que se usa de una order. */
const orderSchema = z.object({
  id: z.string().min(1),
  status: z.string(),
  total_amount: importeSchema,
  transactions: z.object({
    payments: z.array(z.object({ id: z.string() })).min(1),
    refunds: z.array(reembolsoSchema).default([]),
  }),
  /** Solo en la respuesta a la creación. */
  type_response: z.object({ qr_data: z.string().min(1) }).optional(),
});
type Order = z.infer<typeof orderSchema>;

const orderReembolsadaSchema = z.object({ transactions: z.object({ refunds: z.array(reembolsoSchema).min(1) }) });

/** `1999` centavos → `"19.99"`. */
const importe = (centavos: number) => (centavos / 100).toFixed(2);

const esImporteValido = (centavos: number) => Number.isSafeInteger(centavos) && centavos > 0;

/**
 * Referencia externa de una order: la descripción de la venta, solo con los caracteres que admite Mercado Pago, y un
 * sufijo que la hace única, porque una venta puede tener más de un cobro. «Venta V-00412» → `Venta-V-00412-1f0c9a3e`.
 */
function referenciaExterna(descripcion: string): string {
  const sufijo = `-${randomUUID().slice(0, 8)}`;
  const texto = descripcion
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-');
  return texto.slice(0, LARGO_DE_LA_REFERENCIA_EXTERNA - sufijo.length) + sufijo;
}

/** Interpreta una respuesta correcta. Si no tiene la forma esperada, cuenta como una falla del servicio. */
function leer<T>(esquema: z.ZodType<T>, respuesta: RespuestaMercadoPago): T {
  if (respuesta.status < 200 || respuesta.status >= 300) {
    throw new MercadoPagoNoDisponible(`Mercado Pago respondió ${errorInformado(respuesta)}.`);
  }
  const resultado = esquema.safeParse(respuesta.cuerpo);
  if (!resultado.success) {
    throw new MercadoPagoNoDisponible('La respuesta de Mercado Pago no tiene la forma esperada.', { cause: resultado.error });
  }
  return resultado.data;
}

/**
 * Ejecuta una operación del procesador. Toda falla de comunicación queda en el log con su motivo y responde
 * `PAGO_PROCESADOR_NO_DISPONIBLE`, sin exponer lo que informó Mercado Pago.
 */
async function ejecutar<T>(operacion: string, accion: () => Promise<T>): Promise<T> {
  try {
    return await accion();
  } catch (error) {
    if (!(error instanceof MercadoPagoNoDisponible)) throw error;
    logger.warn({ err: error, operacion }, 'Mercado Pago no completó una operación');
    throw new ApiError(ERRORES.PROCESADOR_NO_DISPONIBLE);
  }
}

export interface ConfiguracionMercadoPago {
  token: string;
  /** Identificador externo de la caja a la que se asocian las orders. */
  externalPosId: string;
}

/**
 * Mercado Pago presencial (convenciones, sección 7.7; decisiones de implementación, D04): cada cobro es una order con
 * Código QR en el modelo dinámico, que vence a los 10 minutos. La referencia del cobro es el id de la order.
 */
export function crearProcesadorMercadoPago({ token, externalPosId }: ConfiguracionMercadoPago): ProcesadorPagos {
  const cliente = crearClienteMercadoPago(token);
  const rutaDe = (referencia: string) => `/v1/orders/${encodeURIComponent(referencia)}`;

  /** Order de una referencia. `null` si Mercado Pago no la conoce. */
  async function obtenerOrder(referencia: string): Promise<Order | null> {
    if (!referencia.startsWith(PREFIJO_DE_ORDER)) return null;
    const respuesta = await cliente.consultar(rutaDe(referencia));
    return respuesta.status === 404 ? null : leer(orderSchema, respuesta);
  }

  return {
    async crearCobro(solicitud: SolicitudCobro): Promise<Cobro> {
      if (!esImporteValido(solicitud.importe)) {
        throw new RangeError(`El importe de ${solicitud.importe} centavos no es válido para un cobro.`);
      }
      return ejecutar('crearCobro', async () => {
        const total = importe(solicitud.importe);
        const vencimiento = new Date(Date.now() + MINUTOS_DE_VIGENCIA * 60_000);
        const respuesta = await cliente.enviar('/v1/orders', {
          type: 'qr',
          total_amount: total,
          description: solicitud.descripcion,
          external_reference: referenciaExterna(solicitud.descripcion),
          expiration_time: `PT${MINUTOS_DE_VIGENCIA}M`,
          config: { qr: { external_pos_id: externalPosId, mode: 'dynamic' } },
          transactions: { payments: [{ amount: total }] },
          items: [{ title: solicitud.descripcion, unit_price: total, quantity: 1, unit_measure: 'unit' }],
        });
        const order = leer(orderSchema, respuesta);
        if (!order.type_response) throw new MercadoPagoNoDisponible(`La order ${order.id} no trae su código QR.`);
        return {
          referencia: order.id,
          estado: ESTADOS[order.status] ?? EstadoCobro.PENDIENTE,
          importe: solicitud.importe,
          qr: order.type_response.qr_data,
          vencimiento,
        };
      });
    },

    consultarEstado(referencia: string): Promise<Cobro | null> {
      return ejecutar('consultarEstado', async () => {
        const order = await obtenerOrder(referencia);
        if (!order) return null;
        return { referencia, estado: ESTADOS[order.status] ?? EstadoCobro.PENDIENTE, importe: order.total_amount };
      });
    },

    cancelarCobro(referencia: string): Promise<boolean> {
      return ejecutar('cancelarCobro', async () => {
        if (!referencia.startsWith(PREFIJO_DE_ORDER)) return false;
        const respuesta = await cliente.enviar(`${rutaDe(referencia)}/cancel`);
        // 409: la order ya no está en `created`, porque se pagó, venció o se canceló antes, o está en uso
        if (respuesta.status === 404 || respuesta.status === 409) return false;
        return leer(z.object({ status: z.string() }), respuesta).status === 'canceled';
      });
    },

    reintegrar(referencia: string, centavos: number): Promise<Reintegro | null> {
      return ejecutar('reintegrar', async () => {
        const order = await obtenerOrder(referencia);
        if (!order || ESTADOS[order.status] !== EstadoCobro.APROBADO) return null;
        const previos = order.transactions.refunds;
        const reintegrado = previos.filter((r) => r.status !== 'failed').reduce((total, r) => total + r.amount, 0);
        if (!esImporteValido(centavos) || centavos > order.total_amount - reintegrado) return null;

        // El reembolso total va sin cuerpo; el parcial indica el pago y el importe
        const esTotal = centavos === order.total_amount;
        const respuesta = await cliente.enviar(
          `${rutaDe(referencia)}/refund`,
          esTotal ? undefined : { transactions: [{ id: order.transactions.payments[0]!.id, amount: importe(centavos) }] },
        );
        if (RECHAZOS_DE_REEMBOLSO.has(respuesta.status)) {
          logger.warn({ referencia, motivo: errorInformado(respuesta) }, 'Mercado Pago no admitió un reembolso');
          return null;
        }
        const { refunds } = leer(orderReembolsadaSchema, respuesta).transactions;
        const anteriores = new Set(previos.map((r) => r.id));
        const nuevo = refunds.find((r) => !anteriores.has(r.id)) ?? refunds.at(-1)!;
        return nuevo.status === 'failed' ? null : { referencia: nuevo.id, importe: centavos };
      });
    },
  };
}
