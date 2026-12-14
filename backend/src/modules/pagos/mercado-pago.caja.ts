import { z } from 'zod';
import { errorInformado, type ClienteMercadoPago, type RespuestaMercadoPago } from './mercado-pago.cliente';

/**
 * Ubicación con la que se crea la sucursal: la API la exige y los datos fiscales del negocio no la incluyen. Es un valor
 * de prueba (Monumento a la Bandera, Rosario). Antes de operar con la cuenta real se reemplaza por el domicilio del
 * local: Mercado Pago la usa para calcular impuestos y para ubicar el comercio en su mapa (convenciones, sección 7.7).
 */
export const UBICACION_DE_PRUEBA = {
  street_number: '581',
  street_name: 'Santa Fe',
  city_name: 'Rosario',
  state_name: 'Santa Fe',
  latitude: -32.94779,
  longitude: -60.63038,
  reference: 'Ubicación de prueba',
} as const;

const NOMBRE_SUCURSAL = 'Local central';
const NOMBRE_CAJA = 'Caja 1';

/** Los identificadores llegan como número o como texto, según el recurso. */
const recursoSchema = z.object({ id: z.union([z.number(), z.string()]).transform(String), external_id: z.string().nullish() });
const sucursalesSchema = z.object({ results: z.array(recursoSchema) });
const cajasSchema = z.object({ data: z.array(recursoSchema) });

export interface DatosDeLaCaja {
  /** Cuenta de Mercado Pago que recibe los cobros. */
  userId: string;
  externalStoreId: string;
  externalPosId: string;
}

/** Recurso de la cuenta, con `creada` en verdadero si lo creó esta ejecución. */
export interface RecursoConfigurado {
  id: string;
  creada: boolean;
}

function leer<T>(esquema: z.ZodType<T>, respuesta: RespuestaMercadoPago, accion: string): T {
  if (respuesta.status < 200 || respuesta.status >= 300) {
    throw new Error(`Mercado Pago no permitió ${accion}: ${errorInformado(respuesta)}.`);
  }
  // La búsqueda de sucursales figura en la documentación como objeto y, en su ejemplo, dentro de una lista
  return esquema.parse(Array.isArray(respuesta.cuerpo) ? respuesta.cuerpo[0] : respuesta.cuerpo);
}

async function asegurarSucursal(cliente: ClienteMercadoPago, datos: DatosDeLaCaja): Promise<RecursoConfigurado> {
  const ruta = `/users/${datos.userId}/stores`;
  const busqueda = await cliente.consultar(`${ruta}/search?external_id=${datos.externalStoreId}`);
  // Sin coincidencias, la búsqueda responde 404 o una lista vacía
  const encontradas = busqueda.status === 404 ? [] : leer(sucursalesSchema, busqueda, 'consultar la sucursal').results;
  const existente = encontradas.find((sucursal) => sucursal.external_id === datos.externalStoreId);
  if (existente) return { id: existente.id, creada: false };

  const alta = await cliente.enviar(ruta, {
    name: NOMBRE_SUCURSAL,
    external_id: datos.externalStoreId,
    location: UBICACION_DE_PRUEBA,
  });
  return { id: leer(recursoSchema, alta, 'crear la sucursal').id, creada: true };
}

async function asegurarCaja(
  cliente: ClienteMercadoPago,
  datos: DatosDeLaCaja,
  sucursalId: string,
): Promise<RecursoConfigurado> {
  const busqueda = await cliente.consultar(`/v2/pos?external_id=${datos.externalPosId}`);
  const encontradas = busqueda.status === 404 ? [] : leer(cajasSchema, busqueda, 'consultar la caja').data;
  const existente = encontradas.find((caja) => caja.external_id === datos.externalPosId);
  if (existente) return { id: existente.id, creada: false };

  const alta = await cliente.enviar('/v2/pos', {
    name: NOMBRE_CAJA,
    store_id: sucursalId,
    external_id: datos.externalPosId,
    config: { qr: { operating_mode: 'pdv' } },
  });
  return { id: leer(recursoSchema, alta, 'crear la caja').id, creada: true };
}

/**
 * Deja creadas en la cuenta de Mercado Pago la sucursal y la caja a las que se asocian los cobros. Las busca por su
 * identificador externo y crea solo lo que falta, de modo que puede repetirse.
 */
export async function configurarCaja(
  cliente: ClienteMercadoPago,
  datos: DatosDeLaCaja,
): Promise<{ sucursal: RecursoConfigurado; caja: RecursoConfigurado }> {
  const sucursal = await asegurarSucursal(cliente, datos);
  return { sucursal, caja: await asegurarCaja(cliente, datos, sucursal.id) };
}
