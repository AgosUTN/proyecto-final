import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { cuitValido } from '../src/shared/cuit';
import { registrarVerificadorDeUso } from '../src/shared/db/uso';
import { dinero } from '../src/shared/dinero';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const RUTA = '/api/proveedores';

/** CUIT con dígito verificador válido. */
const CUIT_A = '30712345671';
const CUIT_B = '20123456786';
const CUIT_C = '27301112225';

function datos(cambios: Record<string, unknown> = {}) {
  return {
    razonSocial: 'Cristalería Rigolleau S.A.',
    cuit: CUIT_A,
    email: 'ventas@rigolleau.test',
    telefono: '011 4000-1234',
    plazoEntregaDias: 5,
    metodosPago: ['TRANSFERENCIA'],
    condicionTributaria: 'IVA',
    montoMinimoCompra: 150000,
    ...cambios,
  };
}

describe('CUIT', () => {
  it('valida el dígito verificador, con o sin guiones', () => {
    expect(cuitValido('30-71234567-1')).toBe(true);
    expect(cuitValido(CUIT_B)).toBe(true);
    expect(cuitValido(CUIT_C)).toBe(true);
    expect(cuitValido('30712345670')).toBe(false);
    expect(cuitValido('3071234567')).toBe(false);
    expect(cuitValido('3071234567a')).toBe(false);
  });
});

describe('Dinero', () => {
  it('opera en centavos y redondea a dos decimales', () => {
    expect(dinero.aCentavos(1234.56)).toBe(123456);
    expect(dinero.aPesos(123456)).toBe(1234.56);
    expect(dinero.redondear(0.1 + 0.2)).toBe(0.3);
  });
});

describe('Proveedores', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['proveedores:gestionar']);
  });

  const crear = (body: Record<string, unknown>) => request(contexto.app).post(RUTA).set('Cookie', cookie).send(body);
  const editar = (id: number, body: Record<string, unknown>) =>
    request(contexto.app).put(`${RUTA}/${id}`).set('Cookie', cookie).send(body);
  const obtener = (id: number) => request(contexto.app).get(`${RUTA}/${id}`).set('Cookie', cookie);
  const crearProveedor = async (cambios: Record<string, unknown> = {}) => {
    const respuesta = await crear(datos(cambios));
    expect(respuesta.status).toBe(201);
    return respuesta.body.datos as { id: number };
  };

  describe('POST /api/proveedores', () => {
    it('crea un proveedor con el CUIT sin guiones, el correo en minúsculas y los métodos sin repetir', async () => {
      const { body } = await crear(
        datos({
          razonSocial: '  Cristalería Rigolleau S.A. ',
          cuit: '30-71234567-1',
          email: ' Ventas@Rigolleau.TEST ',
          metodosPago: ['EFECTIVO', 'TRANSFERENCIA', 'EFECTIVO'],
          montoMinimoCompra: 150000.5,
        }),
      ).expect(201);
      expect(body).toEqual({
        datos: {
          id: expect.any(Number),
          razonSocial: 'Cristalería Rigolleau S.A.',
          cuit: CUIT_A,
          condicionTributaria: 'IVA',
          plazoEntregaDias: 5,
          montoMinimoCompra: 150000.5,
          activo: true,
          email: 'ventas@rigolleau.test',
          telefono: '011 4000-1234',
          metodosPago: ['TRANSFERENCIA', 'EFECTIVO'],
          fechaCreacion: expect.any(String),
        },
      });
    });

    it('rechaza un CUIT repetido, aunque llegue con guiones', async () => {
      await crearProveedor();
      const { body } = await crear(datos({ razonSocial: 'Otra razón social', cuit: '30-71234567-1' })).expect(409);
      expect(body).toEqual({
        status: 409,
        code: 'PROVEEDOR_CUIT_DUPLICADO',
        mensaje: 'Ya existe un proveedor con ese CUIT.',
        campos: { cuit: 'PROVEEDOR_CUIT_DUPLICADO' },
      });
    });

    it('rechaza el CUIT de un proveedor inactivo', async () => {
      const proveedor = await crearProveedor();
      await contexto.orm.em.fork().nativeUpdate(Proveedor, { id: proveedor.id }, { activo: false });
      await crear(datos()).expect(409);
    });

    it('rechaza un CUIT con dígito verificador inválido o con otro formato', async () => {
      expect((await crear(datos({ cuit: '30712345670' })).expect(400)).body.campos).toEqual({ cuit: 'FORMATO_INVALIDO' });
      expect((await crear(datos({ cuit: '30.71234567.1' })).expect(400)).body.campos).toEqual({ cuit: 'FORMATO_INVALIDO' });
    });

    it('exige al menos un método de pago de la lista', async () => {
      expect((await crear(datos({ metodosPago: [] })).expect(400)).body.campos).toEqual({ metodosPago: 'DEMASIADO_CORTO' });
      expect((await crear(datos({ metodosPago: ['TARJETA'] })).expect(400)).body.campos).toEqual({
        'metodosPago.0': 'VALOR_NO_PERMITIDO',
      });
    });

    it('valida el monto mínimo, el plazo de entrega y la condición tributaria', async () => {
      const { body } = await crear(
        datos({ montoMinimoCompra: 10.005, plazoEntregaDias: -1, condicionTributaria: 'RESPONSABLE' }),
      ).expect(400);
      expect(body.campos).toEqual({
        montoMinimoCompra: 'FORMATO_INVALIDO',
        plazoEntregaDias: 'FUERA_DE_RANGO',
        condicionTributaria: 'VALOR_NO_PERMITIDO',
      });
      expect((await crear(datos({ montoMinimoCompra: -1 })).expect(400)).body.campos).toEqual({
        montoMinimoCompra: 'FUERA_DE_RANGO',
      });
    });

    it('valida el body', async () => {
      const { body } = await crear({ razonSocial: 'X', email: 'sin-arroba', activo: true }).expect(400);
      expect(body.campos).toEqual({
        cuit: 'REQUERIDO',
        email: 'FORMATO_INVALIDO',
        telefono: 'REQUERIDO',
        plazoEntregaDias: 'REQUERIDO',
        metodosPago: 'REQUERIDO',
        condicionTributaria: 'REQUERIDO',
        montoMinimoCompra: 'REQUERIDO',
        activo: 'CAMPO_NO_PERMITIDO',
      });
    });
  });

  describe('PUT /api/proveedores/:id', () => {
    it('actualiza todos los datos y conserva su propio CUIT', async () => {
      const proveedor = await crearProveedor();
      const { body } = await editar(
        proveedor.id,
        datos({
          razonSocial: 'Rigolleau',
          condicionTributaria: 'MONOTRIBUTO',
          plazoEntregaDias: 10,
          metodosPago: ['CHEQUE'],
          montoMinimoCompra: 0,
        }),
      ).expect(200);
      expect(body.datos).toMatchObject({
        razonSocial: 'Rigolleau',
        cuit: CUIT_A,
        condicionTributaria: 'MONOTRIBUTO',
        plazoEntregaDias: 10,
        metodosPago: ['CHEQUE'],
        montoMinimoCompra: 0,
      });
    });

    it('rechaza el CUIT de otro proveedor', async () => {
      await crearProveedor();
      const otro = await crearProveedor({ cuit: CUIT_B });
      const { body } = await editar(otro.id, datos({ cuit: CUIT_A })).expect(409);
      expect(body.code).toBe('PROVEEDOR_CUIT_DUPLICADO');
    });

    it('responde 404 NO_ENCONTRADO si el proveedor no existe', async () => {
      const { body } = await editar(9999, datos()).expect(404);
      expect(body.code).toBe('NO_ENCONTRADO');
    });
  });

  describe('GET /api/proveedores', () => {
    beforeEach(async () => {
      await crearProveedor({ razonSocial: 'Cristalería Rigolleau', montoMinimoCompra: 150000 });
      await crearProveedor({
        razonSocial: 'Bazar Mayorista Sur',
        cuit: CUIT_B,
        email: 'compras@mayoristasur.test',
        condicionTributaria: 'MONOTRIBUTO',
        montoMinimoCompra: 20000,
      });
      const inactivo = await crearProveedor({ razonSocial: 'Textil Antiguo', cuit: CUIT_C, condicionTributaria: 'EXENTO' });
      await contexto.orm.em.fork().nativeUpdate(Proveedor, { id: inactivo.id }, { activo: false });
    });

    const listar = (query = '') => request(contexto.app).get(`${RUTA}${query}`).set('Cookie', cookie).expect(200);
    const nombres = (body: { datos: { razonSocial: string }[] }) => body.datos.map((p) => p.razonSocial);

    it('pagina, ordena por razón social y oculta los inactivos', async () => {
      const { body } = await listar();
      expect(body).toMatchObject({ total: 2, pagina: 1, tamanio: 25 });
      expect(nombres(body)).toEqual(['Bazar Mayorista Sur', 'Cristalería Rigolleau']);
      expect(body.datos[0]).toEqual({
        id: expect.any(Number),
        razonSocial: 'Bazar Mayorista Sur',
        cuit: CUIT_B,
        condicionTributaria: 'MONOTRIBUTO',
        plazoEntregaDias: 5,
        montoMinimoCompra: 20000,
        activo: true,
      });
    });

    it('incluye los inactivos y filtra por condición tributaria', async () => {
      expect((await listar('?incluirInactivos=true')).body.total).toBe(3);
      expect(nombres((await listar('?condicionTributaria=EXENTO&incluirInactivos=true')).body)).toEqual(['Textil Antiguo']);
    });

    it('busca por razón social, por correo y por CUIT con o sin guiones', async () => {
      expect(nombres((await listar('?q=rigo')).body)).toEqual(['Cristalería Rigolleau']);
      expect(nombres((await listar('?q=mayoristasur')).body)).toEqual(['Bazar Mayorista Sur']);
      expect(nombres((await listar('?q=20-12345678')).body)).toEqual(['Bazar Mayorista Sur']);
      expect(nombres((await listar(`?q=${CUIT_A}`)).body)).toEqual(['Cristalería Rigolleau']);
    });

    it('ordena por monto mínimo y rechaza columnas fuera de la lista blanca', async () => {
      expect(nombres((await listar('?orden=montoMinimoCompra&direccion=desc')).body)).toEqual([
        'Cristalería Rigolleau',
        'Bazar Mayorista Sur',
      ]);
      const { body } = await request(contexto.app).get(`${RUTA}?orden=email`).set('Cookie', cookie).expect(400);
      expect(body.campos).toEqual({ orden: 'VALOR_NO_PERMITIDO' });
    });
  });

  describe('DELETE /api/proveedores/:id', () => {
    it('aplica baja física a un proveedor sin órdenes de compra', async () => {
      const proveedor = await crearProveedor();
      await request(contexto.app).delete(`${RUTA}/${proveedor.id}`).set('Cookie', cookie).expect(200, {
        datos: { baja: 'fisica' },
      });
      await obtener(proveedor.id).expect(404);
    });

    describe('con un módulo que lo utiliza (simula las órdenes de compra)', () => {
      let quitar: (() => void) | undefined;
      afterEach(() => quitar?.());

      it('aplica baja lógica a un proveedor utilizado', async () => {
        const proveedor = await crearProveedor();
        quitar = registrarVerificadorDeUso({
          recurso: 'proveedor',
          modulo: 'prueba',
          enUso: async (id) => id === proveedor.id,
        });
        await request(contexto.app)
          .delete(`${RUTA}/${proveedor.id}`)
          .set('Cookie', cookie)
          .expect(200, { datos: { baja: 'logica' } });
      });
    });
  });

  describe('POST /api/proveedores/:id/reactivar', () => {
    it('vuelve a activar un proveedor inactivo', async () => {
      const proveedor = await crearProveedor();
      await contexto.orm.em.fork().nativeUpdate(Proveedor, { id: proveedor.id }, { activo: false });
      const { body } = await request(contexto.app)
        .post(`${RUTA}/${proveedor.id}/reactivar`)
        .set('Cookie', cookie)
        .expect(200);
      expect(body.datos).toMatchObject({ id: proveedor.id, activo: true });
    });

    it('responde 404 NO_ENCONTRADO si el proveedor no existe', async () => {
      await request(contexto.app).post(`${RUTA}/9999/reactivar`).set('Cookie', cookie).expect(404);
    });
  });

  describe('Auditoría', () => {
    it('RNS-AUD-02: registra el alta, la modificación y la baja de un proveedor', async () => {
      const proveedor = await crearProveedor();
      await request(contexto.app)
        .put(`${RUTA}/${proveedor.id}`)
        .set('Cookie', cookie)
        .send(datos({ telefono: '011 4000-9999' }))
        .expect(200);
      await request(contexto.app).delete(`${RUTA}/${proveedor.id}`).set('Cookie', cookie).expect(200);

      const registros = await contexto.orm.em.fork().find(ObjetoAuditoria, { entidad: 'PROVEEDOR', idEntidad: proveedor.id });
      const motivos = registros.map((r) => r.motivoSistema);
      expect(motivos).toContain('ALTA_razon_social_FROM_NULL_TO_Cristalería Rigolleau S.A.');
      expect(motivos).toContain('MODIFICACION_telefono_FROM_011 4000-1234_TO_011 4000-9999');
      expect(motivos).toContain('BAJA_FISICA_cuit_FROM_30712345671_TO_NULL');
    });
  });

  describe('Acceso', () => {
    it('responde 401 SESION_INVALIDA sin sesión', async () => {
      const { body } = await request(contexto.app).get(RUTA).expect(401);
      expect(body.code).toBe('SESION_INVALIDA');
    });

    it('responde 403 SIN_PERMISO sin el permiso proveedores:gestionar', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:registrar'] });
      const otra = await iniciarSesion(contexto.app, 'vendedor');
      const { body } = await request(contexto.app).get(RUTA).set('Cookie', otra).expect(403);
      expect(body.code).toBe('SIN_PERMISO');
    });
  });
});
