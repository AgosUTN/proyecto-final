import { env } from '../config/env';
import { crearClienteMercadoPago } from '../modules/pagos/mercado-pago.cliente';
import { configurarCaja } from '../modules/pagos/mercado-pago.caja';
import { logger } from '../shared/logger';

/**
 * `npm run mp:configurar`: crea en Mercado Pago la sucursal y la caja que faltan, con las credenciales del entorno
 * (convenciones, sección 7.7). No depende del valor de `PROCESADOR_PAGOS`.
 */
async function main(): Promise<void> {
  const { MP_ACCESS_TOKEN, MP_USER_ID, MP_EXTERNAL_STORE_ID, MP_EXTERNAL_POS_ID } = env;
  if (!MP_ACCESS_TOKEN || !MP_USER_ID) {
    throw new Error('Faltan MP_ACCESS_TOKEN o MP_USER_ID en las variables de entorno.');
  }
  const { sucursal, caja } = await configurarCaja(crearClienteMercadoPago(MP_ACCESS_TOKEN), {
    userId: MP_USER_ID,
    externalStoreId: MP_EXTERNAL_STORE_ID,
    externalPosId: MP_EXTERNAL_POS_ID,
  });
  const resultado = (creada: boolean) => (creada ? 'creada' : 'ya existía');
  logger.info(`Sucursal ${MP_EXTERNAL_STORE_ID}: ${resultado(sucursal.creada)} (id ${sucursal.id}).`);
  logger.info(`Caja ${MP_EXTERNAL_POS_ID}: ${resultado(caja.creada)} (id ${caja.id}).`);
}

main().catch((error: unknown) => {
  logger.error({ err: error }, 'No se pudo configurar la caja de Mercado Pago');
  process.exitCode = 1;
});
