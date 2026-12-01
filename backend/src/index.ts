import 'reflect-metadata';
import { MikroORM, RequestContext } from '@mikro-orm/mysql';
import { crearApp } from './app';
import { env } from './config/env';
import { ENTIDADES } from './modules';
import { canalesVentaService } from './modules/canales-venta/canales-venta.service';
import { mediosPagoService } from './modules/medios-pago/medios-pago.service';
import { politicaDevolucionService } from './modules/politica-devolucion/politica-devolucion.service';
import { usuariosService } from './modules/usuarios/usuarios.service';
import { configuracionOrm } from './shared/db/mikro-orm.config';
import { logger } from './shared/logger';

/** Crea el administrador inicial si la base no tiene usuarios (convenciones, sección 7.5). */
async function asegurarAdministradorInicial(orm: MikroORM): Promise<void> {
  const { ADMIN_USUARIO, ADMIN_EMAIL, ADMIN_CONTRASENA } = env;
  const datos =
    ADMIN_USUARIO && ADMIN_EMAIL && ADMIN_CONTRASENA
      ? { nombreUsuario: ADMIN_USUARIO, email: ADMIN_EMAIL, contrasena: ADMIN_CONTRASENA }
      : null;

  const resultado = await RequestContext.create(orm.em, () => usuariosService.asegurarAdministradorInicial(datos));
  if (resultado === 'creado') {
    logger.info(`Se creó el administrador inicial «${ADMIN_USUARIO}» con el rol «Administrador».`);
  } else if (resultado === 'sin-datos') {
    logger.warn(
      'La base no tiene usuarios y faltan ADMIN_USUARIO, ADMIN_EMAIL o ADMIN_CONTRASENA: no se creó el administrador inicial.',
    );
  }
}

/**
 * Crea los catálogos de filas fijas que falten: canales de venta, medios de pago y política de devolución
 * (convenciones, sección 7.5). Las filas existentes no se modifican.
 */
async function asegurarCatalogosFijos(orm: MikroORM): Promise<void> {
  const creados = await RequestContext.create(orm.em, async () => ({
    canales: await canalesVentaService.asegurarCatalogo(),
    medios: await mediosPagoService.asegurarCatalogo(),
    politica: await politicaDevolucionService.asegurarRegistro(),
  }));
  if (creados.canales || creados.medios || creados.politica) {
    logger.info(
      `Catálogos fijos creados: ${creados.canales} canales de venta, ${creados.medios} medios de pago` +
        `${creados.politica ? ' y la política de devolución' : ''}.`,
    );
  }
}

async function main() {
  const orm = await MikroORM.init(configuracionOrm(ENTIDADES));

  // Crea o actualiza las tablas según las entidades, sin borrar tablas ni columnas (convenciones, sección 7.5).
  await orm.schema.update({ safe: true });
  await asegurarAdministradorInicial(orm);
  await asegurarCatalogosFijos(orm);

  crearApp(orm).listen(env.PORT, () => {
    logger.info(`API de negocio escuchando en el puerto ${env.PORT}`);
  });
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'No se pudo iniciar la API de negocio');
  process.exit(1);
});
