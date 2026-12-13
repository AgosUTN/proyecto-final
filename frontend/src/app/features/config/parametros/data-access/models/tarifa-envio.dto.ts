import { components } from '@core/http/generated/api';

/** Fila del listado de tarifas de envío (contrato: `TarifaEnvioFila`). */
export type TarifaEnvioFilaDto = components['schemas']['TarifaEnvioFila'];
/** Detalle de una tarifa (contrato: `TarifaEnvioDetalle`). */
export type TarifaEnvioDetalleDto = components['schemas']['TarifaEnvioDetalle'];
/** Edición de una tarifa (contrato: `TarifaEnvioEdicion`). La provincia es fija. */
export type TarifaEnvioEdicionDto = components['schemas']['TarifaEnvioEdicion'];
/** Configuración de los envíos: el monto mínimo para el envío gratuito (contrato: `ConfiguracionEnvio`). */
export type ConfiguracionEnvioDto = components['schemas']['ConfiguracionEnvio'];
/** Edición de la configuración de los envíos (contrato: `ConfiguracionEnvioEdicion`). */
export type ConfiguracionEnvioEdicionDto = components['schemas']['ConfiguracionEnvioEdicion'];
