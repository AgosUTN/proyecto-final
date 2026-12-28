import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { configuracionVencimientosService } from '../src/modules/configuracion-vencimientos/configuracion-vencimientos.service';
import type { Permiso } from '../src/shared/auth/permisos';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';

const RUTA = '/api/configuracion-vencimientos';

describe('Configuración de los vencimientos', () => {
  const contexto = usarContextoDePrueba();
  const asegurar = () => contexto.enContexto(() => configuracionVencimientosService.asegurarRegistro());
  const sesion = async (permisos: Permiso[], nombreUsuario = 'gerente') => {
    await crearUsuario(contexto.orm, { nombreUsuario, permisos });
    return iniciarSesion(contexto.app, nombreUsuario);
  };
  const guardar = (cookie: string[], diasAnticipacionVencimientos: unknown) =>
    request(contexto.app).put(RUTA).set('Cookie', cookie).send({ diasAnticipacionVencimientos });

  beforeEach(async () => {
    await asegurar();
  });

  it('se crea al arrancar con 7 días, una sola vez', async () => {
    expect(await asegurar()).toBe(false);
    const cookie = await sesion(['parametros:editar']);
    const { body } = await request(contexto.app).get(RUTA).set('Cookie', cookie).expect(200);
    expect(body.datos.diasAnticipacionVencimientos).toBe(7);
  });

  it('la consulta quien gestiona las compras y la edita solo parametros:editar, sin auditoría', async () => {
    const compras = await sesion(['compras:gestionar'], 'compras');
    await request(contexto.app).get(RUTA).set('Cookie', compras).expect(200);
    await guardar(compras, 10).expect(403);
    const parametros = await sesion(['parametros:editar']);
    const { body } = await guardar(parametros, 0).expect(200);
    expect(body.datos.diasAnticipacionVencimientos).toBe(0);
    expect(await contexto.orm.em.fork().count(ObjetoAuditoria, {})).toBe(0);
  });

  it('admite un entero de 0 a 60', async () => {
    const cookie = await sesion(['parametros:editar']);
    await guardar(cookie, 60).expect(200);
    for (const valor of [-1, 61]) {
      expect((await guardar(cookie, valor).expect(400)).body.campos).toEqual({
        diasAnticipacionVencimientos: 'FUERA_DE_RANGO',
      });
    }
    expect((await guardar(cookie, 1.5).expect(400)).body.campos).toEqual({
      diasAnticipacionVencimientos: 'FORMATO_INVALIDO',
    });
  });
});
