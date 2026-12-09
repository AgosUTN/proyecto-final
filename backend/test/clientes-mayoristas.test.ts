import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClienteMayorista } from '../src/modules/clientes-mayoristas/cliente-mayorista.entity';
import { registrarVerificadorDeUso } from '../src/shared/db/uso';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const RUTA = '/api/clientes-mayoristas';

const DIRECCION = {
  calle: 'Av. Pellegrini',
  numero: '1250',
  piso: '3',
  departamento: 'B',
  codigoPostal: 's2000abc',
  localidad: 'Rosario',
  provincia: 'SANTA_FE',
};

/** Formulario válido: CUIT con guiones, correo con mayúsculas y código postal en minúsculas, que se normalizan. */
const FORMULARIO = {
  razonSocial: 'Regalería del Litoral S.R.L.',
  cuit: '20-12345678-6',
  condicionIva: 'RESPONSABLE_INSCRIPTO',
  emailFacturacion: 'Facturas@Litoral.test',
  limiteCredito: 500000.5,
  plazoPagoDefault: 30,
  telefono: '0341 455-1234',
  direccionFiscal: DIRECCION,
  direccionEntrega: { ...DIRECCION, calle: 'Bv. Oroño', numero: 'S/N', piso: '', departamento: null },
  usuarioId: null,
};

describe('Clientes mayoristas', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];
  let quitarVerificador: (() => void) | undefined;

  beforeEach(async () => {
    cookie = await sesionCon(contexto.orm, contexto.app, ['mayoristas:administrar', 'auditoria:leer']);
  });
  afterEach(() => {
    quitarVerificador?.();
    quitarVerificador = undefined;
  });

  const crear = (body: Record<string, unknown>) => request(contexto.app).post(RUTA).set('Cookie', cookie).send(body);
  const editar = (id: number, body: Record<string, unknown>) =>
    request(contexto.app).put(`${RUTA}/${id}`).set('Cookie', cookie).send(body);
  const eliminar = (id: number) => request(contexto.app).delete(`${RUTA}/${id}`).set('Cookie', cookie);
  const obtener = (id: number) => request(contexto.app).get(`${RUTA}/${id}`).set('Cookie', cookie);
  const crearCliente = async (datos: Record<string, unknown> = {}) => {
    const respuesta = await crear({ ...FORMULARIO, ...datos });
    expect(respuesta.status).toBe(201);
    return respuesta.body.datos as { id: number };
  };
  const desactivar = (id: number) => contexto.orm.em.fork().nativeUpdate(ClienteMayorista, { id }, { activo: false });
  /** Simula un módulo que utiliza al cliente, como las ventas mayoristas (convenciones, sección 7.2). */
  const marcarUtilizado = (id: number) => {
    quitarVerificador = registrarVerificadorDeUso({
      recurso: 'cliente-mayorista',
      modulo: 'ventas-mayoristas',
      enUso: async (idCliente) => idCliente === id,
    });
  };

  describe('POST /api/clientes-mayoristas', () => {
    it('crea un cliente con los datos normalizados y las direcciones separadas en campos', async () => {
      const { body } = await crear({ ...FORMULARIO, razonSocial: ' Regalería del Litoral S.R.L. ' }).expect(201);
      expect(body).toEqual({
        datos: {
          id: expect.any(Number),
          razonSocial: 'Regalería del Litoral S.R.L.',
          cuit: '20123456786',
          limiteCredito: 500000.5,
          plazoPagoDefault: 30,
          localidadEntrega: 'Rosario',
          provinciaEntrega: 'SANTA_FE',
          activo: true,
          condicionIva: 'RESPONSABLE_INSCRIPTO',
          emailFacturacion: 'facturas@litoral.test',
          telefono: '0341 455-1234',
          direccionFiscal: { ...DIRECCION, codigoPostal: 'S2000ABC' },
          direccionEntrega: {
            ...DIRECCION,
            calle: 'Bv. Oroño',
            numero: 'S/N',
            piso: null,
            departamento: null,
            codigoPostal: 'S2000ABC',
          },
          usuario: null,
        },
      });
    });

    it('guarda el límite de crédito como DECIMAL(12,2) y las direcciones en columnas con prefijo', async () => {
      const { id } = await crearCliente({ limiteCredito: 19.99 });
      const em = contexto.orm.em.fork();
      expect((await em.findOneOrFail(ClienteMayorista, id)).limiteCredito).toBe(1999);
      const [fila] = await em
        .getConnection()
        .execute(
          'select limite_credito as limite, direccion_fiscal_calle as calle, direccion_entrega_numero as numero ' +
            'from cliente_mayorista where id = ?',
          [id],
        );
      expect(fila).toEqual({ limite: '19.99', calle: 'Av. Pellegrini', numero: 'S/N' });
    });

    it('Decisión CLIENTE_MAYORISTA: rechaza un CUIT con el dígito verificador incorrecto', async () => {
      const { body } = await crear({ ...FORMULARIO, cuit: '20-12345678-7' }).expect(400);
      expect(body).toMatchObject({ status: 400, code: 'VALIDACION', campos: { cuit: 'FORMATO_INVALIDO' } });
    });

    it('Decisión CLIENTE_MAYORISTA: rechaza un CUIT duplicado, también el de un cliente inactivo', async () => {
      const { id } = await crearCliente();
      const { body } = await crear({ ...FORMULARIO, cuit: '20123456786' }).expect(409);
      expect(body).toEqual({
        status: 409,
        code: 'CLIENTE_MAYORISTA_CUIT_DUPLICADO',
        mensaje: 'Ya existe un cliente mayorista, activo o inactivo, con ese CUIT.',
        campos: { cuit: 'CLIENTE_MAYORISTA_CUIT_DUPLICADO' },
      });
      await desactivar(id);
      expect((await crear(FORMULARIO).expect(409)).body.code).toBe('CLIENTE_MAYORISTA_CUIT_DUPLICADO');
    });

    it('Decisión CLIENTE_MAYORISTA: el CUIT de un proveedor no impide dar de alta al cliente', async () => {
      await request(contexto.app)
        .post('/api/proveedores')
        .set('Cookie', await sesionConProveedores())
        .send({
          razonSocial: 'Proveedor',
          cuit: '20123456786',
          email: 'p@p.test',
          telefono: '0341 455-0000',
          plazoEntregaDias: 1,
          metodosPago: ['EFECTIVO'],
          condicionTributaria: 'IVA',
          montoMinimoCompra: 0,
          tasaInteresMoraAnual: 0,
          condicionPagoHabitualId: null,
        })
        .expect(201);
      await crear(FORMULARIO).expect(201);
    });

    it('Decisión CLIENTE_MAYORISTA: valida los campos del formulario', async () => {
      const { body } = await crear({
        razonSocial: '',
        cuit: '20.12345678.6',
        condicionIva: 'INSCRIPTO',
        emailFacturacion: 'facturas',
        limiteCredito: 10.555,
        plazoPagoDefault: 366,
        telefono: '12345',
        direccionFiscal: DIRECCION,
        usuarioId: 0,
        estado: 'ACTIVO',
      }).expect(400);
      expect(body.campos).toEqual({
        razonSocial: 'DEMASIADO_CORTO',
        cuit: 'FORMATO_INVALIDO',
        condicionIva: 'VALOR_NO_PERMITIDO',
        emailFacturacion: 'FORMATO_INVALIDO',
        limiteCredito: 'FORMATO_INVALIDO',
        plazoPagoDefault: 'FUERA_DE_RANGO',
        telefono: 'DEMASIADO_CORTO',
        direccionEntrega: 'REQUERIDO',
        usuarioId: 'FUERA_DE_RANGO',
        estado: 'CAMPO_NO_PERMITIDO',
      });
    });

    it('Decisión Direccion: valida los campos de cada dirección', async () => {
      const { body } = await crear({
        ...FORMULARIO,
        direccionFiscal: {
          calle: ' ',
          numero: '12345678901',
          piso: 'x'.repeat(11),
          codigoPostal: '200',
          localidad: '',
          provincia: 'CAPITAL',
        },
        direccionEntrega: { ...DIRECCION, codigoPostal: 'S2000AB', pais: 'AR' },
      }).expect(400);
      expect(body.campos).toEqual({
        'direccionFiscal.calle': 'DEMASIADO_CORTO',
        'direccionFiscal.numero': 'DEMASIADO_LARGO',
        'direccionFiscal.piso': 'DEMASIADO_LARGO',
        'direccionFiscal.codigoPostal': 'FORMATO_INVALIDO',
        'direccionFiscal.localidad': 'DEMASIADO_CORTO',
        'direccionFiscal.provincia': 'VALOR_NO_PERMITIDO',
        'direccionEntrega.codigoPostal': 'FORMATO_INVALIDO',
        'direccionEntrega.pais': 'CAMPO_NO_PERMITIDO',
      });
    });

    it('Decisión Direccion: acepta un código postal de 4 dígitos', async () => {
      const { body } = await crear({ ...FORMULARIO, direccionEntrega: { ...DIRECCION, codigoPostal: '2000' } });
      expect(body.datos.direccionEntrega.codigoPostal).toBe('2000');
    });

    it('Decisión CLIENTE_MAYORISTA: admite límite de crédito 0 y plazo 0', async () => {
      const { body } = await crear({ ...FORMULARIO, limiteCredito: 0, plazoPagoDefault: 0 }).expect(201);
      expect(body.datos).toMatchObject({ limiteCredito: 0, plazoPagoDefault: 0 });
    });
  });

  describe('Usuario de acceso', () => {
    it('Decisión CLIENTE_MAYORISTA: asocia un usuario activo y lo devuelve en el detalle', async () => {
      const usuario = await crearUsuario(contexto.orm, { nombreUsuario: 'litoral' });
      const { body } = await crear({ ...FORMULARIO, usuarioId: usuario.id }).expect(201);
      expect(body.datos.usuario).toEqual({ id: usuario.id, nombreUsuario: 'litoral' });
      expect((await obtener(body.datos.id).expect(200)).body.datos.usuario).toEqual({
        id: usuario.id,
        nombreUsuario: 'litoral',
      });
    });

    it('Decisión CLIENTE_MAYORISTA: rechaza un usuario inexistente, inactivo o asociado con otro cliente', async () => {
      const inactivo = await crearUsuario(contexto.orm, { nombreUsuario: 'inactivo', activo: false });
      const ocupado = await crearUsuario(contexto.orm, { nombreUsuario: 'ocupado' });
      await crearCliente({ cuit: '33693450239', usuarioId: ocupado.id });
      for (const usuarioId of [9999, inactivo.id, ocupado.id]) {
        const { body } = await crear({ ...FORMULARIO, usuarioId }).expect(409);
        expect(body).toEqual({
          status: 409,
          code: 'CLIENTE_MAYORISTA_USUARIO_NO_DISPONIBLE',
          mensaje: 'El usuario no existe, está inactivo o ya está asociado con otro cliente mayorista.',
          campos: { usuarioId: 'CLIENTE_MAYORISTA_USUARIO_NO_DISPONIBLE' },
        });
      }
    });

    it('Decisión CLIENTE_MAYORISTA: al editar conserva el propio usuario y permite quitarlo', async () => {
      const usuario = await crearUsuario(contexto.orm, { nombreUsuario: 'litoral' });
      const { id } = await crearCliente({ usuarioId: usuario.id });
      await editar(id, { ...FORMULARIO, usuarioId: usuario.id }).expect(200);
      const { body } = await editar(id, FORMULARIO).expect(200);
      expect(body.datos.usuario).toBeNull();
    });
  });

  describe('GET /api/clientes-mayoristas/usuarios-disponibles', () => {
    /** Sesión de quien administra clientes mayoristas y usuarios: el permiso que exige elegir una cuenta de acceso. */
    const sesionDeGestor = async () => {
      await crearUsuario(contexto.orm, {
        nombreUsuario: 'gestor',
        permisos: ['mayoristas:administrar', 'usuarios:administrar'],
      });
      return iniciarSesion(contexto.app, 'gestor');
    };
    const disponibles = (sesion: string[], consulta = '') =>
      request(contexto.app).get(`${RUTA}/usuarios-disponibles${consulta}`).set('Cookie', sesion);

    it('Decisión CLIENTE_MAYORISTA: ofrece los usuarios activos que no están asociados con un cliente', async () => {
      const sesion = await sesionDeGestor();
      const libre = await crearUsuario(contexto.orm, { nombreUsuario: 'libre' });
      await crearUsuario(contexto.orm, { nombreUsuario: 'inactivo', activo: false });
      const ocupado = await crearUsuario(contexto.orm, { nombreUsuario: 'ocupado' });
      const deCuentaInactiva = await crearUsuario(contexto.orm, { nombreUsuario: 'anterior' });
      await crearCliente({ cuit: '33693450239', usuarioId: ocupado.id });
      const dadoDeBaja = await crearCliente({ cuit: '30500010912', usuarioId: deCuentaInactiva.id });
      await desactivar(dadoDeBaja.id);

      const { body } = await disponibles(sesion).expect(200);
      const nombres = body.datos.map((u: { nombreUsuario: string }) => u.nombreUsuario);
      expect(nombres).toEqual(['gestor', 'libre', 'prueba']);
      expect(body).toMatchObject({ total: 3, pagina: 1, tamanio: 25 });

      const busqueda = await disponibles(sesion, '?q=libre@prueba').expect(200);
      expect(busqueda.body.datos).toEqual([{ id: libre.id, nombreUsuario: 'libre', email: 'libre@prueba.test' }]);
    });

    it('Decisión CLIENTE_MAYORISTA: el usuario vuelve a ofrecerse cuando el cliente deja de tenerlo', async () => {
      const sesion = await sesionDeGestor();
      const usuario = await crearUsuario(contexto.orm, { nombreUsuario: 'litoral' });
      const { id } = await crearCliente({ usuarioId: usuario.id });
      expect((await disponibles(sesion, '?q=litoral').expect(200)).body.datos).toEqual([]);

      await editar(id, FORMULARIO).expect(200);
      const { body } = await disponibles(sesion, '?q=litoral').expect(200);
      expect(body.datos).toEqual([{ id: usuario.id, nombreUsuario: 'litoral', email: 'litoral@prueba.test' }]);
    });

    it('exige el permiso para administrar usuarios', async () => {
      const { body } = await disponibles(cookie).expect(403);
      expect(body.code).toBe('SIN_PERMISO');
    });
  });

  describe('GET /api/clientes-mayoristas/:id', () => {
    it('responde 404 NO_ENCONTRADO si el cliente no existe', async () => {
      expect((await obtener(9999).expect(404)).body.code).toBe('NO_ENCONTRADO');
    });
  });

  describe('PUT /api/clientes-mayoristas/:id', () => {
    it('actualiza el formulario completo, incluidas las direcciones, y admite conservar el propio CUIT', async () => {
      const { id } = await crearCliente();
      const { body } = await editar(id, {
        ...FORMULARIO,
        cuit: '20123456786',
        limiteCredito: 19.99,
        direccionEntrega: { ...DIRECCION, localidad: 'Funes', piso: null },
      }).expect(200);
      expect(body.datos).toMatchObject({
        id,
        limiteCredito: 19.99,
        localidadEntrega: 'Funes',
        direccionEntrega: { localidad: 'Funes', piso: null, departamento: 'B' },
      });
      expect((await contexto.orm.em.fork().findOneOrFail(ClienteMayorista, id)).limiteCredito).toBe(1999);
    });

    it('Decisión CLIENTE_MAYORISTA: rechaza el CUIT de otro cliente al editar', async () => {
      await crearCliente();
      const { id } = await crearCliente({ cuit: '33-69345023-9' });
      expect((await editar(id, FORMULARIO).expect(409)).body.campos).toEqual({
        cuit: 'CLIENTE_MAYORISTA_CUIT_DUPLICADO',
      });
    });

    it('responde 404 NO_ENCONTRADO si el cliente no existe', async () => {
      await editar(9999, FORMULARIO).expect(404);
    });
  });

  describe('GET /api/clientes-mayoristas', () => {
    beforeEach(async () => {
      await crearCliente({ razonSocial: 'Vajilla Norte', cuit: '20123456786' });
      await crearCliente({
        razonSocial: 'Bazar Central',
        cuit: '33693450239',
        direccionEntrega: { ...DIRECCION, localidad: 'Córdoba', codigoPostal: 'X5000ABC', provincia: 'CORDOBA' },
      });
      const inactivo = await crearCliente({ razonSocial: 'Aceros Discontinuados', cuit: '20200000030' });
      await desactivar(inactivo.id);
    });

    const listar = (query = '') => request(contexto.app).get(`${RUTA}${query}`).set('Cookie', cookie).expect(200);
    const razones = async (query = '') =>
      (await listar(query)).body.datos.map((c: { razonSocial: string }) => c.razonSocial);

    it('pagina, ordena por razón social y oculta los inactivos', async () => {
      const { body } = await listar('?tamanio=1');
      expect(body).toMatchObject({ total: 2, pagina: 1, tamanio: 1 });
      expect(body.datos[0]).toEqual({
        id: expect.any(Number),
        razonSocial: 'Bazar Central',
        cuit: '33693450239',
        limiteCredito: 500000.5,
        plazoPagoDefault: 30,
        localidadEntrega: 'Córdoba',
        provinciaEntrega: 'CORDOBA',
        activo: true,
      });
      expect(await razones('?incluirInactivos=true')).toEqual([
        'Aceros Discontinuados',
        'Bazar Central',
        'Vajilla Norte',
      ]);
    });

    it('busca por razón social o por CUIT, con o sin guiones', async () => {
      expect(await razones('?q=vajilla')).toEqual(['Vajilla Norte']);
      expect(await razones('?q=33-6934')).toEqual(['Bazar Central']);
    });

    it('filtra por la provincia de la dirección de entrega', async () => {
      expect(await razones('?provincia=CORDOBA')).toEqual(['Bazar Central']);
      const { body } = await request(contexto.app).get(`${RUTA}?provincia=OTRA`).set('Cookie', cookie).expect(400);
      expect(body.campos).toEqual({ provincia: 'VALOR_NO_PERMITIDO' });
    });

    it('ordena por las columnas de la lista blanca y rechaza el resto', async () => {
      expect(await razones('?orden=cuit&direccion=desc')).toEqual(['Bazar Central', 'Vajilla Norte']);
      const { body } = await request(contexto.app).get(`${RUTA}?orden=telefono`).set('Cookie', cookie).expect(400);
      expect(body.campos).toEqual({ orden: 'VALOR_NO_PERMITIDO' });
    });
  });

  describe('DELETE y reactivar', () => {
    it('Decisión CLIENTE_MAYORISTA: aplica baja física a un cliente sin ventas', async () => {
      const { id } = await crearCliente();
      expect((await eliminar(id).expect(200)).body).toEqual({ datos: { baja: 'fisica' } });
      await obtener(id).expect(404);
    });

    it('Decisión CLIENTE_MAYORISTA: aplica baja lógica a un cliente utilizado y lo reactiva sin condiciones', async () => {
      const { id } = await crearCliente();
      marcarUtilizado(id);
      expect((await eliminar(id).expect(200)).body).toEqual({ datos: { baja: 'logica' } });
      expect((await obtener(id).expect(200)).body.datos.activo).toBe(false);
      const { body } = await request(contexto.app).post(`${RUTA}/${id}/reactivar`).set('Cookie', cookie).expect(200);
      expect(body.datos).toMatchObject({ id, activo: true });
    });

    it('responde 404 NO_ENCONTRADO si el cliente no existe', async () => {
      await eliminar(9999).expect(404);
      await request(contexto.app).post(`${RUTA}/9999/reactivar`).set('Cookie', cookie).expect(404);
    });
  });

  describe('Auditoría', () => {
    const motivos = async (query: Record<string, string>) => {
      const { body } = await request(contexto.app)
        .get('/api/auditoria')
        .set('Cookie', cookie)
        .query({ entidad: 'CLIENTE_MAYORISTA', tamanio: 100, ...query })
        .expect(200);
      return (body.datos as { motivoSistema: string }[]).map((fila) => fila.motivoSistema).sort();
    };

    it('RNS-AUD-02: registra el alta con un registro por campo, incluidos los de cada dirección', async () => {
      await crearCliente();
      const registros = await motivos({ accion: 'ALTA' });
      expect(registros).toContain('ALTA_limite_credito_FROM_NULL_TO_500000.50');
      expect(registros).toContain('ALTA_direccion_fiscal_calle_FROM_NULL_TO_Av. Pellegrini');
      expect(registros).toContain('ALTA_direccion_entrega_numero_FROM_NULL_TO_S/N');
      expect(registros).toContain('ALTA_cuit_FROM_NULL_TO_20123456786');
    });

    it('RNS-AUD-02: registra solo los campos modificados, también dentro de una dirección', async () => {
      const usuario = await crearUsuario(contexto.orm, { nombreUsuario: 'litoral' });
      const { id } = await crearCliente();
      await editar(id, FORMULARIO).expect(200);
      expect(await motivos({ accion: 'MODIFICACION' })).toEqual([]);

      await editar(id, {
        ...FORMULARIO,
        plazoPagoDefault: 45,
        direccionEntrega: { ...FORMULARIO.direccionEntrega, localidad: 'Funes' },
        usuarioId: usuario.id,
      }).expect(200);
      expect(await motivos({ accion: 'MODIFICACION' })).toEqual([
        'MODIFICACION_direccion_entrega_localidad_FROM_Rosario_TO_Funes',
        'MODIFICACION_plazo_pago_default_FROM_30_TO_45',
        `MODIFICACION_usuario_id_FROM_NULL_TO_${usuario.id}`,
      ]);
    });

    it('RNS-AUD-02: registra la baja lógica', async () => {
      const { id } = await crearCliente();
      marcarUtilizado(id);
      await eliminar(id).expect(200);
      expect(await motivos({ accion: 'BAJA_LOGICA' })).toEqual(['BAJA_LOGICA_activo_FROM_true_TO_false']);
    });
  });

  describe('Acceso', () => {
    it('responde 401 SESION_INVALIDA sin sesión', async () => {
      expect((await request(contexto.app).get(RUTA).expect(401)).body.code).toBe('SESION_INVALIDA');
    });

    it('responde 403 SIN_PERMISO sin el permiso mayoristas:administrar', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:registrar'] });
      const otra = await iniciarSesion(contexto.app, 'vendedor');
      for (const solicitud of [
        request(contexto.app).get(RUTA),
        request(contexto.app).post(RUTA).send(FORMULARIO),
        request(contexto.app).post(`${RUTA}/1/reactivar`),
      ]) {
        expect((await solicitud.set('Cookie', otra).expect(403)).body.code).toBe('SIN_PERMISO');
      }
    });
  });

  /** Sesión de otro usuario con permiso sobre proveedores. */
  async function sesionConProveedores() {
    await crearUsuario(contexto.orm, { nombreUsuario: 'compras', permisos: ['proveedores:gestionar'] });
    return iniciarSesion(contexto.app, 'compras');
  }
});
