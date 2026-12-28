import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CondicionPago } from '../src/modules/condiciones-pago/condicion-pago.entity';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { registrarVerificadorDeUso } from '../src/shared/db/uso';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const RUTA = '/api/proveedores';

/** Formulario válido: CUIT con guiones y email con mayúsculas, que se normalizan al guardar. */
const FORMULARIO = {
  razonSocial: 'Cristalería del Sur S.A.',
  cuit: '20-12345678-6',
  email: 'Ventas@Cristaleria.test',
  telefono: '011 4555-1234',
  plazoEntregaDias: 5,
  metodosPago: ['TRANSFERENCIA', 'CHEQUE'],
  condicionTributaria: 'IVA',
  montoMinimoCompra: 150000.5,
  tasaInteresMoraAnual: 36.5,
  condicionPagoHabitualId: null,
};

describe('Proveedores', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['proveedores:gestionar', 'auditoria:leer']);
  });
  let quitarVerificador: (() => void) | undefined;
  afterEach(() => {
    quitarVerificador?.();
    quitarVerificador = undefined;
  });

  const crear = (body: Record<string, unknown>) => request(contexto.app).post(RUTA).set('Cookie', cookie).send(body);
  const editar = (id: number, body: Record<string, unknown>) =>
    request(contexto.app).put(`${RUTA}/${id}`).set('Cookie', cookie).send(body);
  const eliminar = (id: number) => request(contexto.app).delete(`${RUTA}/${id}`).set('Cookie', cookie);
  const obtener = (id: number) => request(contexto.app).get(`${RUTA}/${id}`).set('Cookie', cookie);
  const crearProveedor = async (datos: Record<string, unknown> = {}) => {
    const respuesta = await crear({ ...FORMULARIO, ...datos });
    expect(respuesta.status).toBe(201);
    return respuesta.body.datos as { id: number };
  };
  const desactivar = (id: number) => contexto.orm.em.fork().nativeUpdate(Proveedor, { id }, { activo: false });
  /** Simula un módulo que utiliza al proveedor, como las órdenes de compra (convenciones, sección 7.2). */
  const marcarUtilizado = (id: number) => {
    quitarVerificador = registrarVerificadorDeUso({
      recurso: 'proveedor',
      modulo: 'ordenes-de-compra',
      enUso: async (idProveedor) => idProveedor === id,
    });
  };

  describe('POST /api/proveedores', () => {
    it('crea un proveedor con el CUIT en 11 dígitos, el email en minúsculas y el monto mínimo con dos decimales', async () => {
      const { body } = await crear({
        ...FORMULARIO,
        razonSocial: '  Cristalería del Sur S.A. ',
        metodosPago: ['CHEQUE', 'TRANSFERENCIA', 'CHEQUE'],
      }).expect(201);
      expect(body).toEqual({
        datos: {
          id: expect.any(Number),
          razonSocial: 'Cristalería del Sur S.A.',
          cuit: '20123456786',
          condicionTributaria: 'IVA',
          plazoEntregaDias: 5,
          montoMinimoCompra: 150000.5,
          activo: true,
          email: 'ventas@cristaleria.test',
          telefono: '011 4555-1234',
          metodosPago: ['TRANSFERENCIA', 'CHEQUE'],
          tasaInteresMoraAnual: 36.5,
          condicionPagoHabitual: null,
        },
      });
    });

    it('Decisión PROVEEDOR: guarda los métodos de pago como códigos sin repetir, en el orden del modelo', async () => {
      const { id } = await crearProveedor({ metodosPago: ['EFECTIVO', 'TRANSFERENCIA', 'EFECTIVO'] });
      const [fila] = await contexto.orm.em
        .fork()
        .getConnection()
        .execute('select metodos_pago as metodos from proveedor where id = ?', [id]);
      expect(fila.metodos).toBe('TRANSFERENCIA,EFECTIVO');
    });

    it('omite en el detalle un método de pago guardado que no es un código', async () => {
      const { id } = await crearProveedor();
      await contexto.orm.em.fork().nativeUpdate(Proveedor, { id }, { metodosPago: 'CHEQUE, transferencia y efectivo' });
      expect((await obtener(id).expect(200)).body.datos.metodosPago).toEqual(['CHEQUE']);
    });

    it('guarda el monto mínimo como DECIMAL(12,2) y lo lee en centavos', async () => {
      const { id } = await crearProveedor({ montoMinimoCompra: 19.99 });
      const em = contexto.orm.em.fork();
      expect((await em.findOneOrFail(Proveedor, id)).montoMinimoCompra).toBe(1999);
      const [fila] = await em.getConnection().execute('select monto_minimo_compra as monto from proveedor where id = ?', [id]);
      expect(fila.monto).toBe('19.99');
    });

    it('Decisión PROVEEDOR: acepta CUIT válidos con y sin guiones, incluido el verificador 0 (resto 0)', async () => {
      for (const [cuit, guardado] of [
        ['20-12345678-6', '20123456786'],
        ['33693450239', '33693450239'],
        ['20-20000003-0', '20200000030'],
      ]) {
        const { body } = await crear({ ...FORMULARIO, cuit }).expect(201);
        expect(body.datos.cuit).toBe(guardado);
      }
    });

    it('Decisión PROVEEDOR: rechaza un CUIT con el dígito verificador incorrecto como error de formato', async () => {
      const { body } = await crear({ ...FORMULARIO, cuit: '20-12345678-7' }).expect(400);
      expect(body).toMatchObject({ status: 400, code: 'VALIDACION', campos: { cuit: 'FORMATO_INVALIDO' } });
    });

    it('Decisión PROVEEDOR: rechaza un CUIT cuyo verificador calculado es 10 (resto 1), con cualquier último dígito', async () => {
      for (let digito = 0; digito <= 9; digito++) {
        const { body } = await crear({ ...FORMULARIO, cuit: `20-20000009-${digito}` }).expect(400);
        expect(body.campos).toEqual({ cuit: 'FORMATO_INVALIDO' });
      }
    });

    it('rechaza un CUIT sin 11 dígitos o con otros separadores con FORMATO_INVALIDO', async () => {
      for (const cuit of ['2012345678', '201234567860', '20.12345678.6', '20-1234567-86', 'CUIT']) {
        const { body } = await crear({ ...FORMULARIO, cuit }).expect(400);
        expect(body.campos).toEqual({ cuit: 'FORMATO_INVALIDO' });
      }
    });

    it('Decisión PROVEEDOR: rechaza un CUIT duplicado, escrito con o sin guiones', async () => {
      await crearProveedor({ cuit: '20-12345678-6' });
      for (const cuit of ['20123456786', '20-12345678-6']) {
        const { body } = await crear({ ...FORMULARIO, razonSocial: 'Otra razón social', cuit }).expect(409);
        expect(body).toEqual({
          status: 409,
          code: 'PROVEEDOR_CUIT_DUPLICADO',
          mensaje: 'Ya existe un proveedor, activo o inactivo, con ese CUIT.',
          campos: { cuit: 'PROVEEDOR_CUIT_DUPLICADO' },
        });
      }
    });

    it('Decisión PROVEEDOR: dos altas simultáneas con el mismo CUIT crean un solo proveedor', async () => {
      const respuestas = await Promise.all([crear(FORMULARIO), crear(FORMULARIO), crear(FORMULARIO)]);
      expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409, 409]);
      for (const rechazada of respuestas.filter((r) => r.status === 409)) {
        expect(rechazada.body).toMatchObject({
          code: 'PROVEEDOR_CUIT_DUPLICADO',
          campos: { cuit: 'PROVEEDOR_CUIT_DUPLICADO' },
        });
      }
    });

    it('Decisión PROVEEDOR: el CUIT de un proveedor inactivo tampoco se repite', async () => {
      const { id } = await crearProveedor();
      await desactivar(id);
      const { body } = await crear(FORMULARIO).expect(409);
      expect(body.code).toBe('PROVEEDOR_CUIT_DUPLICADO');
    });

    it('Decisión PROVEEDOR: valida los campos del formulario', async () => {
      const { body } = await crear({
        razonSocial: ' ',
        cuit: '20-12345678-6',
        email: 'ventas',
        telefono: '12345',
        plazoEntregaDias: 366,
        metodosPago: [],
        condicionTributaria: 'RESPONSABLE_INSCRIPTO',
        montoMinimoCompra: 10.555,
        tasaInteresMoraAnual: 100.5,
        condicionPagoHabitualId: 'Contado',
      }).expect(400);
      expect(body.campos).toEqual({
        razonSocial: 'DEMASIADO_CORTO',
        email: 'FORMATO_INVALIDO',
        telefono: 'DEMASIADO_CORTO',
        plazoEntregaDias: 'FUERA_DE_RANGO',
        metodosPago: 'DEMASIADO_CORTO',
        condicionTributaria: 'VALOR_NO_PERMITIDO',
        montoMinimoCompra: 'FORMATO_INVALIDO',
        tasaInteresMoraAnual: 'FUERA_DE_RANGO',
        condicionPagoHabitualId: 'FORMATO_INVALIDO',
      });

      const limites = await crear({
        ...FORMULARIO,
        razonSocial: 'x'.repeat(151),
        telefono: '1'.repeat(31),
        metodosPago: ['TRANSFERENCIA', 'TARJETA'],
        plazoEntregaDias: -1,
        montoMinimoCompra: -0.01,
      }).expect(400);
      expect(limites.body.campos).toEqual({
        razonSocial: 'DEMASIADO_LARGO',
        telefono: 'DEMASIADO_LARGO',
        'metodosPago.1': 'VALOR_NO_PERMITIDO',
        plazoEntregaDias: 'FUERA_DE_RANGO',
        montoMinimoCompra: 'FUERA_DE_RANGO',
      });

      const sinCampos = await crear({
        ...FORMULARIO,
        plazoEntregaDias: 2.5,
        activo: false,
        montoMinimoCompra: undefined,
        metodosPago: 'Transferencia',
      });
      expect(sinCampos.status).toBe(400);
      expect(sinCampos.body.campos).toEqual({
        plazoEntregaDias: 'FORMATO_INVALIDO',
        montoMinimoCompra: 'REQUERIDO',
        metodosPago: 'FORMATO_INVALIDO',
        activo: 'CAMPO_NO_PERMITIDO',
      });
    });

    it('Decisión PROVEEDOR: admite plazo 0 y monto mínimo 0, y el máximo de DECIMAL(12,2)', async () => {
      const sinMinimo = await crear({ ...FORMULARIO, plazoEntregaDias: 0, montoMinimoCompra: 0 }).expect(201);
      expect(sinMinimo.body.datos).toMatchObject({ plazoEntregaDias: 0, montoMinimoCompra: 0 });

      const maximo = await crear({ ...FORMULARIO, cuit: '33693450239', plazoEntregaDias: 365, montoMinimoCompra: 9999999999.99 });
      expect(maximo.status).toBe(201);
      expect(maximo.body.datos).toMatchObject({ plazoEntregaDias: 365, montoMinimoCompra: 9999999999.99 });

      const excedido = await crear({ ...FORMULARIO, cuit: '20200000030', montoMinimoCompra: 10_000_000_000 }).expect(400);
      expect(excedido.body.campos).toEqual({ montoMinimoCompra: 'FUERA_DE_RANGO' });
    });
  });

  describe('GET /api/proveedores/:id', () => {
    it('devuelve el detalle del proveedor', async () => {
      const { id } = await crearProveedor();
      const { body } = await obtener(id).expect(200);
      expect(body.datos).toMatchObject({ id, cuit: '20123456786', email: 'ventas@cristaleria.test', montoMinimoCompra: 150000.5 });
    });

    it('responde 404 NO_ENCONTRADO si el proveedor no existe', async () => {
      const { body } = await obtener(9999).expect(404);
      expect(body.code).toBe('NO_ENCONTRADO');
    });
  });

  describe('PUT /api/proveedores/:id', () => {
    it('actualiza el formulario completo y admite conservar el propio CUIT', async () => {
      const { id } = await crearProveedor();
      const { body } = await editar(id, {
        ...FORMULARIO,
        cuit: '20123456786',
        razonSocial: 'Cristalería del Sur S.R.L.',
        condicionTributaria: 'MONOTRIBUTO',
        montoMinimoCompra: 19.99,
      }).expect(200);
      expect(body.datos).toMatchObject({
        id,
        razonSocial: 'Cristalería del Sur S.R.L.',
        cuit: '20123456786',
        condicionTributaria: 'MONOTRIBUTO',
        montoMinimoCompra: 19.99,
      });
      expect((await contexto.orm.em.fork().findOneOrFail(Proveedor, id)).montoMinimoCompra).toBe(1999);
    });

    it('Decisión PROVEEDOR: rechaza el CUIT de otro proveedor y un CUIT inválido al editar', async () => {
      await crearProveedor();
      const { id } = await crearProveedor({ cuit: '33-69345023-9' });
      expect((await editar(id, FORMULARIO).expect(409)).body.campos).toEqual({ cuit: 'PROVEEDOR_CUIT_DUPLICADO' });
      expect((await editar(id, { ...FORMULARIO, cuit: '33693450238' }).expect(400)).body.campos).toEqual({
        cuit: 'FORMATO_INVALIDO',
      });
    });

    it('responde 404 NO_ENCONTRADO si el proveedor no existe', async () => {
      await editar(9999, FORMULARIO).expect(404);
    });
  });

  describe('GET /api/proveedores', () => {
    beforeEach(async () => {
      await crearProveedor({
        razonSocial: 'Vidrios Norte',
        cuit: '20123456786',
        condicionTributaria: 'IVA',
        email: 'compras@vidriosnorte.test',
      });
      await crearProveedor({ razonSocial: 'Bazar Central', cuit: '33693450239', condicionTributaria: 'MONOTRIBUTO' });
      await crearProveedor({ razonSocial: 'Mantelería Oeste', cuit: '20200000030', condicionTributaria: 'EXENTO' });
      const inactivo = await crearProveedor({ razonSocial: 'Aceros Discontinuados', cuit: '30500010912' });
      await desactivar(inactivo.id);
    });

    const listar = (query = '') => request(contexto.app).get(`${RUTA}${query}`).set('Cookie', cookie).expect(200);
    const razones = async (query = '') =>
      (await listar(query)).body.datos.map((p: { razonSocial: string }) => p.razonSocial);

    it('pagina, ordena por razón social y oculta los inactivos', async () => {
      const { body } = await listar('?tamanio=2');
      expect(body).toMatchObject({ total: 3, pagina: 1, tamanio: 2 });
      expect(body.datos[0]).toEqual({
        id: expect.any(Number),
        razonSocial: 'Bazar Central',
        cuit: '33693450239',
        condicionTributaria: 'MONOTRIBUTO',
        plazoEntregaDias: 5,
        montoMinimoCompra: 150000.5,
        activo: true,
      });
      expect(body.datos[1].razonSocial).toBe('Mantelería Oeste');
    });

    it('incluye los inactivos con incluirInactivos=true', async () => {
      expect(await razones('?incluirInactivos=true')).toEqual([
        'Aceros Discontinuados',
        'Bazar Central',
        'Mantelería Oeste',
        'Vidrios Norte',
      ]);
    });

    it('busca por razón social, por correo electrónico y por CUIT con guiones o espacios', async () => {
      expect(await razones('?q=vidriosnorte')).toEqual(['Vidrios Norte']);
      expect(await razones('?q=33%2069345023%209')).toEqual(['Bazar Central']);
      expect(await razones('?q=vidrio')).toEqual(['Vidrios Norte']);
      expect(await razones('?q=336934')).toEqual(['Bazar Central']);
      expect(await razones('?q=33-6934')).toEqual(['Bazar Central']);
      expect(await razones('?q=20-20000003-0')).toEqual(['Mantelería Oeste']);
    });

    it('filtra por condición tributaria', async () => {
      expect(await razones('?condicionTributaria=EXENTO')).toEqual(['Mantelería Oeste']);
      const { body } = await request(contexto.app).get(`${RUTA}?condicionTributaria=OTRA`).set('Cookie', cookie).expect(400);
      expect(body.campos).toEqual({ condicionTributaria: 'VALOR_NO_PERMITIDO' });
    });

    it('ordena por las columnas de la lista blanca y rechaza el resto', async () => {
      expect(await razones('?orden=cuit&direccion=desc')).toEqual(['Bazar Central', 'Mantelería Oeste', 'Vidrios Norte']);
      const { body } = await request(contexto.app).get(`${RUTA}?orden=email`).set('Cookie', cookie).expect(400);
      expect(body.campos).toEqual({ orden: 'VALOR_NO_PERMITIDO' });
    });
  });

  describe('DELETE /api/proveedores/:id', () => {
    it('Decisión PROVEEDOR: aplica baja física a un proveedor sin órdenes de compra ni productos', async () => {
      const { id } = await crearProveedor();
      const { body } = await eliminar(id).expect(200);
      expect(body).toEqual({ datos: { baja: 'fisica' } });
      await obtener(id).expect(404);
    });

    it('Decisión PROVEEDOR: aplica baja lógica a un proveedor utilizado', async () => {
      const { id } = await crearProveedor();
      marcarUtilizado(id);
      const { body } = await eliminar(id).expect(200);
      expect(body).toEqual({ datos: { baja: 'logica' } });
      expect((await obtener(id).expect(200)).body.datos.activo).toBe(false);
    });

    it('responde 404 NO_ENCONTRADO si el proveedor no existe', async () => {
      await eliminar(9999).expect(404);
    });
  });

  describe('POST /api/proveedores/:id/reactivar', () => {
    it('Decisión PROVEEDOR: reactiva un proveedor dado de baja lógica, sin condiciones', async () => {
      const { id } = await crearProveedor();
      marcarUtilizado(id);
      await eliminar(id).expect(200);
      const { body } = await request(contexto.app).post(`${RUTA}/${id}/reactivar`).set('Cookie', cookie).expect(200);
      expect(body.datos).toMatchObject({ id, activo: true });
    });

    it('responde 404 NO_ENCONTRADO si el proveedor no existe', async () => {
      await request(contexto.app).post(`${RUTA}/9999/reactivar`).set('Cookie', cookie).expect(404);
    });
  });

  describe('Auditoría', () => {
    const motivos = async (query: Record<string, string>) => {
      const { body } = await request(contexto.app)
        .get('/api/auditoria')
        .set('Cookie', cookie)
        .query({ entidad: 'PROVEEDOR', tamanio: 100, ...query })
        .expect(200);
      return (body.datos as { motivoSistema: string }[]).map((fila) => fila.motivoSistema).sort();
    };

    it('RNS-AUD-02: registra el alta con un registro por campo y el monto mínimo en pesos', async () => {
      await crearProveedor();
      expect(await motivos({ accion: 'ALTA' })).toEqual([
        'ALTA_activo_FROM_NULL_TO_true',
        'ALTA_condicion_pago_habitual_id_FROM_NULL_TO_NULL',
        'ALTA_condicion_tributaria_FROM_NULL_TO_IVA',
        'ALTA_cuit_FROM_NULL_TO_20123456786',
        'ALTA_email_FROM_NULL_TO_ventas@cristaleria.test',
        'ALTA_metodos_pago_FROM_NULL_TO_TRANSFERENCIA,CHEQUE',
        'ALTA_monto_minimo_compra_FROM_NULL_TO_150000.50',
        'ALTA_plazo_entrega_dias_FROM_NULL_TO_5',
        'ALTA_razon_social_FROM_NULL_TO_Cristalería del Sur S.A.',
        'ALTA_tasa_interes_mora_anual_FROM_NULL_TO_36.5',
        'ALTA_telefono_FROM_NULL_TO_011 4555-1234',
      ]);
    });

    it('RNS-AUD-02: registra solo los campos modificados; el mismo monto no cuenta como cambio', async () => {
      const { id } = await crearProveedor();
      await editar(id, FORMULARIO).expect(200);
      expect(await motivos({ accion: 'MODIFICACION' })).toEqual([]);

      await editar(id, { ...FORMULARIO, montoMinimoCompra: 19.99, plazoEntregaDias: 7 }).expect(200);
      expect(await motivos({ accion: 'MODIFICACION' })).toEqual([
        'MODIFICACION_monto_minimo_compra_FROM_150000.50_TO_19.99',
        'MODIFICACION_plazo_entrega_dias_FROM_5_TO_7',
      ]);
    });

    it('RNS-AUD-02: registra la baja física con los valores que tenía el proveedor', async () => {
      const { id } = await crearProveedor();
      await eliminar(id).expect(200);
      const registros = await motivos({ accion: 'BAJA_FISICA', idEntidad: String(id) });
      expect(registros).toHaveLength(11);
      expect(registros).toContain('BAJA_FISICA_monto_minimo_compra_FROM_150000.50_TO_NULL');
      expect(registros).toContain('BAJA_FISICA_cuit_FROM_20123456786_TO_NULL');
    });

    it('RNS-AUD-02: registra la baja lógica y la reactivación', async () => {
      const { id } = await crearProveedor();
      marcarUtilizado(id);
      await eliminar(id).expect(200);
      await request(contexto.app).post(`${RUTA}/${id}/reactivar`).set('Cookie', cookie).expect(200);
      expect(await motivos({ accion: 'BAJA_LOGICA' })).toEqual(['BAJA_LOGICA_activo_FROM_true_TO_false']);
      expect(await motivos({ accion: 'MODIFICACION' })).toEqual(['MODIFICACION_activo_FROM_false_TO_true']);
    });
  });

  describe('Tasa de interés por mora', () => {
    it('Decisión PROVEEDOR: admite 0 y 100, y guarda hasta dos decimales', async () => {
      const cero = await crearProveedor({ tasaInteresMoraAnual: 0 });
      expect((await obtener(cero.id).expect(200)).body.datos.tasaInteresMoraAnual).toBe(0);
      const cien = await crearProveedor({ cuit: '20111111112', tasaInteresMoraAnual: 100 });
      expect((await obtener(cien.id).expect(200)).body.datos.tasaInteresMoraAnual).toBe(100);
      const decimales = await crearProveedor({ cuit: '30712345671', tasaInteresMoraAnual: 12.34 });
      expect((await obtener(decimales.id).expect(200)).body.datos.tasaInteresMoraAnual).toBe(12.34);
    });

    it('Decisión PROVEEDOR: rechaza tres decimales, valores fuera de rango y la tasa faltante', async () => {
      const casos: [unknown, string][] = [
        [12.345, 'FORMATO_INVALIDO'],
        [-0.01, 'FUERA_DE_RANGO'],
        [100.01, 'FUERA_DE_RANGO'],
        ['5', 'FORMATO_INVALIDO'],
        [null, 'REQUERIDO'],
      ];
      for (const [tasaInteresMoraAnual, codigo] of casos) {
        const { body } = await crear({ ...FORMULARIO, tasaInteresMoraAnual }).expect(400);
        expect(body.campos).toEqual({ tasaInteresMoraAnual: codigo });
      }
    });

    it('Decisión PROVEEDOR: la edición cambia la tasa', async () => {
      const { id } = await crearProveedor();
      const { body } = await editar(id, { ...FORMULARIO, tasaInteresMoraAnual: 48 }).expect(200);
      expect(body.datos.tasaInteresMoraAnual).toBe(48);
    });
  });

  describe('Condición de pago habitual', () => {
    const crearCondicion = async (nombre: string, activo = true) => {
      const em = contexto.orm.em.fork();
      const condicion = em.create(CondicionPago, {
        nombre,
        cantidadCuotas: 3,
        diasPrimeraCuota: 30,
        diasEntreCuotas: 30,
        activo,
      });
      await em.flush();
      return condicion.id;
    };
    const desactivarCondicion = (id: number) =>
      contexto.orm.em.fork().nativeUpdate(CondicionPago, { id }, { activo: false });

    it('Decisión PROVEEDOR: asigna una condición activa en el alta y la devuelve resumida', async () => {
      const condicionId = await crearCondicion('3 cuotas a 30 días');
      const { body } = await crear({ ...FORMULARIO, condicionPagoHabitualId: condicionId }).expect(201);
      expect(body.datos.condicionPagoHabitual).toEqual({ id: condicionId, nombre: '3 cuotas a 30 días' });
      const detalle = await obtener(body.datos.id).expect(200);
      expect(detalle.body.datos.condicionPagoHabitual).toEqual({ id: condicionId, nombre: '3 cuotas a 30 días' });
    });

    it('Decisión PROVEEDOR: cambia la condición en la edición', async () => {
      const primera = await crearCondicion('Contado');
      const segunda = await crearCondicion('3 cuotas a 30 días');
      const { id } = await crearProveedor({ condicionPagoHabitualId: primera });
      const { body } = await editar(id, { ...FORMULARIO, condicionPagoHabitualId: segunda }).expect(200);
      expect(body.datos.condicionPagoHabitual).toEqual({ id: segunda, nombre: '3 cuotas a 30 días' });
    });

    it('Decisión PROVEEDOR: rechaza una condición inactiva en el alta y en la edición', async () => {
      const inactiva = await crearCondicion('Vieja', false);
      const esperado = {
        status: 409,
        code: 'PROVEEDOR_CONDICION_PAGO_NO_DISPONIBLE',
        mensaje: 'La condición de pago no existe o está inactiva.',
        campos: { condicionPagoHabitualId: 'PROVEEDOR_CONDICION_PAGO_NO_DISPONIBLE' },
      };
      expect((await crear({ ...FORMULARIO, condicionPagoHabitualId: inactiva }).expect(409)).body).toEqual(esperado);
      const { id } = await crearProveedor();
      expect((await editar(id, { ...FORMULARIO, condicionPagoHabitualId: inactiva }).expect(409)).body).toEqual(esperado);
      expect(await contexto.orm.em.fork().count(Proveedor, {})).toBe(1);
    });

    it('Decisión PROVEEDOR: rechaza una condición inexistente', async () => {
      const { body } = await crear({ ...FORMULARIO, condicionPagoHabitualId: 999999 }).expect(409);
      expect(body.code).toBe('PROVEEDOR_CONDICION_PAGO_NO_DISPONIBLE');
    });

    it('valida el formato del id y exige el campo', async () => {
      const cero = await crear({ ...FORMULARIO, condicionPagoHabitualId: 0 }).expect(400);
      expect(cero.body.campos).toEqual({ condicionPagoHabitualId: 'FUERA_DE_RANGO' });
      const { condicionPagoHabitualId: _, ...sinCondicion } = FORMULARIO;
      const faltante = await crear(sinCondicion).expect(400);
      expect(faltante.body.campos).toEqual({ condicionPagoHabitualId: 'REQUERIDO' });
    });

    it('quita la condición con null', async () => {
      const condicionId = await crearCondicion('Contado');
      const { id } = await crearProveedor({ condicionPagoHabitualId: condicionId });
      const { body } = await editar(id, { ...FORMULARIO, condicionPagoHabitualId: null }).expect(200);
      expect(body.datos.condicionPagoHabitual).toBeNull();
      const guardado = await contexto.orm.em.fork().findOneOrFail(Proveedor, id);
      expect(guardado.condicionPagoHabitual).toBeNull();
    });

    it('Decisión PROVEEDOR: una condición desactivada después de asignarla no impide editar el proveedor', async () => {
      const condicionId = await crearCondicion('3 cuotas a 30 días');
      const { id } = await crearProveedor({ condicionPagoHabitualId: condicionId });
      await desactivarCondicion(condicionId);

      const { body } = await editar(id, {
        ...FORMULARIO,
        razonSocial: 'Cristalería del Sur S.R.L.',
        condicionPagoHabitualId: condicionId,
      }).expect(200);
      expect(body.datos).toMatchObject({
        razonSocial: 'Cristalería del Sur S.R.L.',
        condicionPagoHabitual: { id: condicionId, nombre: '3 cuotas a 30 días' },
      });

      // Quitada, ya no puede volver a asignarse mientras siga inactiva
      await editar(id, { ...FORMULARIO, condicionPagoHabitualId: null }).expect(200);
      await editar(id, { ...FORMULARIO, condicionPagoHabitualId: condicionId }).expect(409);
    });

    it('RNS-AUD-02: audita la tasa y la condición habitual como el resto del proveedor', async () => {
      const condicionId = await crearCondicion('Contado');
      const { id } = await crearProveedor();
      await editar(id, { ...FORMULARIO, tasaInteresMoraAnual: 40, condicionPagoHabitualId: condicionId }).expect(200);
      const { body } = await request(contexto.app)
        .get('/api/auditoria')
        .set('Cookie', cookie)
        .query({ entidad: 'PROVEEDOR', accion: 'MODIFICACION', tamanio: 100 })
        .expect(200);
      expect((body.datos as { motivoSistema: string }[]).map((fila) => fila.motivoSistema).sort()).toEqual([
        `MODIFICACION_condicion_pago_habitual_id_FROM_NULL_TO_${condicionId}`,
        'MODIFICACION_tasa_interes_mora_anual_FROM_36.5_TO_40',
      ]);
    });
  });

  describe('Acceso', () => {
    it('responde 401 SESION_INVALIDA sin sesión', async () => {
      const { body } = await request(contexto.app).get(RUTA).expect(401);
      expect(body.code).toBe('SESION_INVALIDA');
    });

    it('responde 403 SIN_PERMISO sin el permiso proveedores:gestionar', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'deposito', permisos: ['stock:leer'] });
      const otra = await iniciarSesion(contexto.app, 'deposito');
      for (const solicitud of [
        request(contexto.app).get(RUTA),
        request(contexto.app).post(RUTA).send(FORMULARIO),
        request(contexto.app).post(`${RUTA}/1/reactivar`),
      ]) {
        const { body } = await solicitud.set('Cookie', otra).expect(403);
        expect(body.code).toBe('SIN_PERMISO');
      }
    });
  });
});
