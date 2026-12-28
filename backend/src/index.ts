import 'reflect-metadata';
import { MikroORM, RequestContext } from '@mikro-orm/mysql';
import { crearApp } from './app';
import { env } from './config/env';
import { ENTIDADES } from './modules';
import { datosFiscalesService } from './modules/datos-fiscales/datos-fiscales.service';
import { canalesVentaService } from './modules/canales-venta/canales-venta.service';
import { condicionesPagoService } from './modules/condiciones-pago/condiciones-pago.service';
import { configuracionVencimientosService } from './modules/configuracion-vencimientos/configuracion-vencimientos.service';
import { mediosPagoService } from './modules/medios-pago/medios-pago.service';
import { politicaDevolucionService } from './modules/politica-devolucion/politica-devolucion.service';
import { toleranciasCompraService } from './modules/tolerancias-compra/tolerancias-compra.service';
import { tarifasEnvioService } from './modules/tarifas-envio/tarifas-envio.service';
import { iniciarSincronizador } from './modules/tiendanube/tiendanube.sincronizacion';
import { usuariosService } from './modules/usuarios/usuarios.service';
import { configuracionOrm } from './shared/db/mikro-orm.config';
import { logger } from './shared/logger';

/** Crea el administrador inicial si la base no tiene usuarios (convenciones, sección 7.5). */
async function asegurarAdministradorInicial(orm: MikroORM): Promise<void> {
  const { ADMIN_USUARIO, ADMIN_EMAIL, ADMIN_CONTRASENA } = env;
  const datos =
    ADMIN_USUARIO && ADMIN_EMAIL && ADMIN_CONTRASENA
      ? {
          nombreUsuario: ADMIN_USUARIO,
          email: ADMIN_EMAIL,
          contrasena: ADMIN_CONTRASENA,
        }
      : null;

  const resultado = await RequestContext.create(orm.em, () => usuariosService.asegurarAdministradorInicial(datos));
  if (resultado === 'creado') {
    logger.info(
      `Se creó el administrador inicial «${ADMIN_USUARIO}» con el rol «Administrador» y los roles de referencia.`,
    );
  } else if (resultado === 'sin-datos') {
    logger.warn(
      'La base no tiene usuarios y faltan ADMIN_USUARIO, ADMIN_EMAIL o ADMIN_CONTRASENA: no se creó el administrador inicial.',
    );
  }
}

/**
 * Crea los catálogos de filas fijas que falten: canales de venta, medios de pago, política de devolución, datos
 * fiscales, tolerancias de compra, configuración de los vencimientos y tarifas de envío (convenciones, sección 7.5), y la
 * condición de pago «Contado» (decisiones de implementación, CONDICION_PAGO). Las filas existentes no se modifican.
 */
async function asegurarCatalogosFijos(orm: MikroORM): Promise<void> {
  const creados = await RequestContext.create(orm.em, async () => ({
    canales: await canalesVentaService.asegurarCatalogo(),
    medios: await mediosPagoService.asegurarCatalogo(),
    politica: await politicaDevolucionService.asegurarRegistro(),
    datosFiscales: await datosFiscalesService.asegurarRegistro(),
    tolerancias: await toleranciasCompraService.asegurarRegistro(),
    vencimientos: await configuracionVencimientosService.asegurarRegistro(),
    envios: await tarifasEnvioService.asegurarCatalogo(),
    contado: await condicionesPagoService.asegurarContado(),
  }));
  const { envios } = creados;
  if (
    creados.canales ||
    creados.medios ||
    creados.politica ||
    creados.datosFiscales ||
    creados.tolerancias ||
    creados.vencimientos ||
    envios.tarifas ||
    envios.configuracion
  ) {
    const registros = [
      ...(creados.politica ? ['la política de devolución'] : []),
      ...(creados.datosFiscales ? ['los datos fiscales'] : []),
      ...(creados.tolerancias ? ['las tolerancias de compra'] : []),
      ...(creados.vencimientos ? ['la configuración de los vencimientos'] : []),
      ...(envios.tarifas ? [`${envios.tarifas} tarifas de envío`] : []),
      ...(envios.configuracion ? ['la configuración de los envíos'] : []),
    ];
    logger.info(
      `Catálogos fijos creados: ${creados.canales} canales de venta, ${creados.medios} medios de pago` +
        `${registros.map((r) => `, ${r}`).join('')}.`,
    );
  }
  if (creados.contado) logger.info('Se creó la condición de pago «Contado».');
}

async function main() {
  logger.info(`Base de datos ${env.BASE_DE_DATOS}: ${env.DB_HOST}`);
  const orm = await MikroORM.init(configuracionOrm(ENTIDADES));

  // Crea o actualiza las tablas según las entidades, sin borrar tablas ni columnas (convenciones, sección 7.5).
  await orm.schema.update({ safe: true });
  await asegurarAdministradorInicial(orm);
  await asegurarCatalogosFijos(orm);
  if (env.SERVICIO_CORREO === 'simulado' && env.NODE_ENV === 'production') {
    logger.warn(
      'SERVICIO_CORREO es «simulado»: los códigos de verificación no se envían por correo electrónico y solo quedan en este registro.',
    );
  }

  crearApp(orm).listen(env.PORT, () => {
    logger.info(`API de negocio escuchando en el puerto ${env.PORT}`);
  });
  // Envía a Tiendanube los cambios pendientes (convenciones, sección 7.12)
  if (env.TIENDANUBE_SINCRONIZACION === 'activa') iniciarSincronizador(orm);
  else logger.info('TIENDANUBE_SINCRONIZACION está inactiva: la sincronización con la tienda la realiza otro backend.');
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'No se pudo iniciar la API de negocio');
  process.exit(1);
});
