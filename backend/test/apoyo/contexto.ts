import 'reflect-metadata';
import type { Express } from 'express';
import { MikroORM, RequestContext } from '@mikro-orm/mysql';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { crearApp } from '../../src/app';
import { ENTIDADES } from '../../src/modules';
import { configuracionOrm } from '../../src/shared/db/mikro-orm.config';

export interface ContextoDePrueba {
  orm: MikroORM;
  app: Express;
  /** Ejecuta una función dentro de un `RequestContext`, como lo haría una request. */
  enContexto<T>(fn: () => Promise<T>): Promise<T>;
}

/**
 * Vacía todas las tablas con DELETE y sin controlar claves foráneas, dentro de una transacción para que el cambio de
 * `FOREIGN_KEY_CHECKS` rija en la misma conexión. Reemplaza a `orm.schema.clear()`, que usa TRUNCATE: en InnoDB cada
 * TRUNCATE recrea la tabla y, en Docker Desktop, la limpieza de cada caso llevaba varios segundos aunque las tablas
 * estuvieran vacías. Los ids no se reinician: los tests no dependen de sus valores.
 */
export async function vaciarTablas(orm: MikroORM): Promise<void> {
  const tablas = new Set(
    [...orm.getMetadata()]
      .filter((meta) => meta.tableName && !meta.embeddable && !meta.virtual && !meta.abstract)
      .map((meta) => meta.tableName),
  );
  await orm.em.fork().transactional(async (em) => {
    await em.execute('SET FOREIGN_KEY_CHECKS = 0');
    for (const tabla of tablas) await em.execute(`DELETE FROM \`${tabla}\``);
    await em.execute('SET FOREIGN_KEY_CHECKS = 1');
  });
}

/**
 * Prepara el ORM y la app para un archivo de tests: conecta a la base de prueba, limpia las tablas antes de cada caso
 * y cierra la conexión al terminar.
 */
export function usarContextoDePrueba(): ContextoDePrueba {
  const contexto = {} as ContextoDePrueba;

  beforeAll(async () => {
    contexto.orm = await MikroORM.init(configuracionOrm(ENTIDADES));
    contexto.app = crearApp(contexto.orm);
    contexto.enContexto = (fn) => RequestContext.create(contexto.orm.em, fn);
  });
  beforeEach(async () => {
    await vaciarTablas(contexto.orm);
  });
  afterAll(async () => {
    await contexto.orm.close();
  });

  return contexto;
}
