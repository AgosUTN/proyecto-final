import 'reflect-metadata';
import type { EntityClass } from '@mikro-orm/core';
import { defineConfig } from '@mikro-orm/mysql';
import { ReflectMetadataProvider } from '@mikro-orm/decorators/legacy';
import { env } from '../../config/env';
import { AuditoriaSubscriber } from '../../modules/auditoria/auditoria.subscriber';
import { logger } from '../logger';
import { BaseEntity } from './base.entity';

/**
 * Configuración de MikroORM. Las entidades se reciben de forma explícita (`ENTIDADES` en `modules/index.ts`), sin
 * rutas con comodines, para que el ORM las encuentre igual con `tsc` y con Vitest.
 */
export function configuracionOrm(entidades: EntityClass<object>[]) {
  return defineConfig({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    dbName: env.DB_NAME,
    // Base compartida que exige SSL: se verifica el certificado del servidor con su autoridad (convenciones, sección 7.5)
    ...(env.DB_SSL_CA && { driverOptions: { ssl: { ca: env.DB_SSL_CA, rejectUnauthorized: true } } }),

    // Decoradores legacy + reflect-metadata (los tipos los emite tsc, o oxc en los tests)
    metadataProvider: ReflectMetadataProvider,
    entities: [BaseEntity, ...entidades],
    discovery: { warnWhenNoEntities: false },
    // Auditoría de los maestros marcados con @Auditada (convenciones, sección 7.4)
    subscribers: [new AuditoriaSubscriber()],

    debug: env.NODE_ENV === 'development',
    colors: false,
    logger: (mensaje) => logger.debug(mensaje),
  });
}
