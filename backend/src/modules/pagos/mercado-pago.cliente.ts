import { randomUUID } from 'node:crypto';

/** API de Mercado Pago. La misma dirección atiende a las cuentas de prueba y a las reales: las distingue la credencial. */
const DIRECCION = 'https://api.mercadopago.com';

/** Espera máxima de una respuesta, en milisegundos. */
const ESPERA_MAXIMA = 10_000;

/** Mercado Pago no respondió o su respuesta no puede interpretarse. El mensaje es para el log. */
export class MercadoPagoNoDisponible extends Error {}

export interface RespuestaMercadoPago {
  status: number;
  /** Cuerpo JSON de la respuesta; `null` si está vacío o no es JSON. */
  cuerpo: unknown;
}

export interface ClienteMercadoPago {
  consultar(ruta: string): Promise<RespuestaMercadoPago>;
  /**
   * Operación que modifica algo en Mercado Pago, con su propia `X-Idempotency-Key`. Si la respuesta no llega o es un
   * error del servidor, se repite una sola vez con la misma clave: Mercado Pago la procesa una única vez.
   */
  enviar(ruta: string, cuerpo?: object): Promise<RespuestaMercadoPago>;
}

/**
 * Errores que informó Mercado Pago, para el log: «409 cannot_cancel_order». Las distintas versiones de la API los
 * informan en `errors` o en `error` y `message`.
 */
export function errorInformado({ status, cuerpo }: RespuestaMercadoPago): string {
  const datos = (cuerpo ?? {}) as { errors?: { code?: unknown; message?: unknown }[]; error?: unknown; message?: unknown };
  const partes = Array.isArray(datos.errors)
    ? datos.errors.map((e) => [e.code, e.message].filter(Boolean).join(': '))
    : [[datos.error, datos.message].filter((valor) => typeof valor === 'string').join(': ')];
  return [status, ...partes.filter(Boolean)].join(' ');
}

/** Cliente de la API de Mercado Pago con la credencial indicada. */
export function crearClienteMercadoPago(token: string): ClienteMercadoPago {
  async function solicitar(metodo: 'GET' | 'POST', ruta: string, clave?: string, cuerpo?: object) {
    let respuesta: Response;
    let texto: string;
    try {
      respuesta = await fetch(`${DIRECCION}${ruta}`, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(metodo === 'POST' && { 'Content-Type': 'application/json' }),
          ...(clave && { 'X-Idempotency-Key': clave }),
        },
        ...(cuerpo && { body: JSON.stringify(cuerpo) }),
        signal: AbortSignal.timeout(ESPERA_MAXIMA),
      });
      texto = await respuesta.text();
    } catch (error) {
      throw new MercadoPagoNoDisponible(`Mercado Pago no respondió ${metodo} ${ruta}.`, { cause: error });
    }
    try {
      return { status: respuesta.status, cuerpo: texto ? (JSON.parse(texto) as unknown) : null };
    } catch {
      return { status: respuesta.status, cuerpo: null };
    }
  }

  return {
    consultar: (ruta) => solicitar('GET', ruta),

    async enviar(ruta, cuerpo) {
      const clave = randomUUID();
      const enviar = () => solicitar('POST', ruta, clave, cuerpo);
      const primera = await enviar().catch((error: unknown) => {
        if (error instanceof MercadoPagoNoDisponible) return null;
        throw error;
      });
      return primera && primera.status < 500 ? primera : enviar();
    },
  };
}
