import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { ToleranciaCompra } from '../src/modules/tolerancias-compra/tolerancia-compra.entity';
import { toleranciasCompraService } from '../src/modules/tolerancias-compra/tolerancias-compra.service';
import type { Permiso } from '../src/shared/auth/permisos';
import { PERMISOS } from '../src/shared/auth/permisos';
import { usarContextoDePrueba } from './apoyo/contexto';
import { sesionCon } from './apoyo/datos';

const RUTA = '/api/tolerancias-compra';

describe('Tolerancias de compra', () => {
  const contexto = usarContextoDePrueba();
  const asegurar = () => contexto.enContexto(() => toleranciasCompraService.asegurarRegistro());

  const tolerancias = { toleranciaPrecioPorcentaje: 2.5, toleranciaCantidadPorcentaje: 10, toleranciaTotalPorcentaje: 1 };

  beforeEach(async () => {
    await asegurar();
  });

  const sesion = (permisos: Permiso[]) => sesionCon(contexto.orm, contexto.app, permisos);

  it('se crea al arrancar con las tres tolerancias en 0, una sola vez', async () => {
    expect(await asegurar()).toBe(false);
    const registros = await contexto.orm.em.fork().find(ToleranciaCompra, {});
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({
      toleranciaPrecioPorcentaje: 0,
      toleranciaCantidadPorcentaje: 0,
      toleranciaTotalPorcentaje: 0,
    });
  });

  it('GET devuelve el registro único con parametros:editar', async () => {
    const cookie = await sesion(['parametros:editar']);
    const { body } = await request(contexto.app).get(RUTA).set('Cookie', cookie).expect(200);
    expect(body.datos).toMatchObject({
      toleranciaPrecioPorcentaje: 0,
      toleranciaCantidadPorcentaje: 0,
      toleranciaTotalPorcentaje: 0,
    });
  });

  it('GET también responde con productos:leer, porque el formulario de producto muestra las generales', async () => {
    const cookie = await sesion(['productos:leer']);
    await request(contexto.app).get(RUTA).set('Cookie', cookie).expect(200);
  });

  it('GET responde 403 SIN_PERMISO sin parametros:editar ni productos:leer', async () => {
    const cookie = await sesion(['ventas:leer', 'compras:gestionar']);
    const { body } = await request(contexto.app).get(RUTA).set('Cookie', cookie).expect(403);
    expect(body.code).toBe('SIN_PERMISO');
  });

  it('PUT edita las tres tolerancias con parametros:editar y queda auditado', async () => {
    const cookie = await sesion(['parametros:editar']);
    const { body } = await request(contexto.app).put(RUTA).set('Cookie', cookie).send(tolerancias).expect(200);
    expect(body.datos).toMatchObject(tolerancias);
    expect((await request(contexto.app).get(RUTA).set('Cookie', cookie).expect(200)).body.datos).toMatchObject(
      tolerancias,
    );
    const auditoria = await contexto.orm.em.fork().find(ObjetoAuditoria, { entidad: 'TOLERANCIA_COMPRA' });
    expect(auditoria.map((registro) => registro.accion)).toEqual(['MODIFICACION', 'MODIFICACION', 'MODIFICACION']);
  });

  it('PUT responde 403 SIN_PERMISO con productos:leer', async () => {
    const cookie = await sesion(['productos:leer']);
    await request(contexto.app).put(RUTA).set('Cookie', cookie).send(tolerancias).expect(403);
  });

  it('PUT valida porcentajes de 0 a 100 con hasta dos decimales', async () => {
    const cookie = await sesion(['parametros:editar']);
    const { body } = await request(contexto.app)
      .put(RUTA)
      .set('Cookie', cookie)
      .send({ toleranciaPrecioPorcentaje: -1, toleranciaCantidadPorcentaje: 100.01, toleranciaTotalPorcentaje: 1.234 })
      .expect(400);
    expect(body.campos).toEqual({
      toleranciaPrecioPorcentaje: 'FUERA_DE_RANGO',
      toleranciaCantidadPorcentaje: 'FUERA_DE_RANGO',
      toleranciaTotalPorcentaje: 'FORMATO_INVALIDO',
    });
    const faltante = await request(contexto.app)
      .put(RUTA)
      .set('Cookie', cookie)
      .send({ toleranciaPrecioPorcentaje: 0, toleranciaCantidadPorcentaje: 100, extra: 1 })
      .expect(400);
    expect(faltante.body.campos).toEqual({ toleranciaTotalPorcentaje: 'REQUERIDO', extra: 'CAMPO_NO_PERMITIDO' });
  });

  it('el catálogo de permisos incluye los de aprobar tolerancias y registrar sin orden', () => {
    expect(PERMISOS).toEqual(expect.arrayContaining(['compras:aprobar-tolerancia', 'compras:registrar-sin-orden']));
  });
});
