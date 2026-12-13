import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { DatosFiscales } from '../src/modules/datos-fiscales/datos-fiscales.entity';
import { datosFiscalesService } from '../src/modules/datos-fiscales/datos-fiscales.service';
import { MedioPago } from '../src/modules/medios-pago/medio-pago.entity';
import { mediosPagoService } from '../src/modules/medios-pago/medios-pago.service';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion, sesionCon } from './apoyo/datos';

const DATOS_VALIDOS = {
  cuit: '30-71234567-1',
  razonSocial: 'Bazar Champagne Florentina S.R.L.',
  domicilioComercial: 'San Martín 1250, Paraná, Entre Ríos',
  ingresosBrutos: '901-123456-7',
  inicioActividades: '1996-03-01',
  condicionIva: 'RESPONSABLE_INSCRIPTO',
  puntoVenta: 3,
  alicuotaIvaGeneral: 21,
  preciosIncluyenIva: true,
  montoMaximoTicket: 150000.5,
  montoIdentificacionConsumidorFinal: 10000000,
};

describe('Datos fiscales', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  const asegurar = () => contexto.enContexto(() => datosFiscalesService.asegurarRegistro());

  beforeEach(async () => {
    await asegurar();
    cookie = await sesionCon(contexto.orm, contexto.app, ['parametros:editar']);
  });

  const obtener = () => request(contexto.app).get('/api/datos-fiscales').set('Cookie', cookie);
  const editar = (datos: object) => request(contexto.app).put('/api/datos-fiscales').set('Cookie', cookie).send(datos);

  it('crea al arrancar el registro único, con el CUIT y la razón social vacíos', async () => {
    expect(await asegurar()).toBe(false);
    expect(await contexto.orm.em.fork().count(DatosFiscales, {})).toBe(1);

    const { body } = await obtener().expect(200);
    expect(body.datos).toEqual({
      cuit: null,
      razonSocial: null,
      domicilioComercial: null,
      ingresosBrutos: null,
      inicioActividades: null,
      condicionIva: 'RESPONSABLE_INSCRIPTO',
      puntoVenta: 1,
      alicuotaIvaGeneral: 21,
      preciosIncluyenIva: true,
      montoMaximoTicket: null,
      montoIdentificacionConsumidorFinal: 10000000,
      completos: false,
      fechaUltimaModificacion: expect.any(String),
    });
  });

  it('edita todos los datos y guarda el CUIT con once dígitos', async () => {
    const { body } = await editar(DATOS_VALIDOS).expect(200);
    expect(body.datos).toMatchObject({ ...DATOS_VALIDOS, cuit: '30712345671', completos: true });
    expect(await contexto.orm.em.fork().count(DatosFiscales, {})).toBe(1);

    // En la base, los importes son DECIMAL(12,2) (convenciones, sección 7.1)
    const [fila] = await contexto.orm.em.fork().execute('select monto_maximo_ticket from datos_fiscales');
    expect(fila).toEqual({ monto_maximo_ticket: '150000.50' });
  });

  it('admite quitar el importe máximo del ticket', async () => {
    await editar(DATOS_VALIDOS).expect(200);
    const { body } = await editar({ ...DATOS_VALIDOS, montoMaximoTicket: null }).expect(200);
    expect(body.datos.montoMaximoTicket).toBeNull();
  });

  it('los datos que figuran en las facturas son opcionales', async () => {
    const sinDatos = { domicilioComercial: null, ingresosBrutos: null, inicioActividades: null };
    const { body } = await editar({ ...DATOS_VALIDOS, ...sinDatos }).expect(200);
    expect(body.datos).toMatchObject({ ...sinDatos, completos: true });
    expect((await editar({ ...DATOS_VALIDOS, domicilioComercial: ' ', inicioActividades: '1996-13-01' }).expect(400)).body.campos).toEqual({
      domicilioComercial: 'DEMASIADO_CORTO',
      inicioActividades: 'FORMATO_INVALIDO',
    });
  });

  it('valida el formulario completo', async () => {
    expect((await editar({}).expect(400)).body.campos).toEqual({
      cuit: 'REQUERIDO',
      razonSocial: 'REQUERIDO',
      condicionIva: 'REQUERIDO',
      puntoVenta: 'REQUERIDO',
      alicuotaIvaGeneral: 'REQUERIDO',
      preciosIncluyenIva: 'REQUERIDO',
      montoMaximoTicket: 'REQUERIDO',
      montoIdentificacionConsumidorFinal: 'REQUERIDO',
    });
    const invalidos = {
      ...DATOS_VALIDOS,
      cuit: '30-71234567-9',
      razonSocial: ' ',
      condicionIva: 'CONSUMIDOR_FINAL',
      puntoVenta: 0,
      alicuotaIvaGeneral: 100.5,
      montoMaximoTicket: 10.123,
      montoIdentificacionConsumidorFinal: -1,
    };
    expect((await editar(invalidos).expect(400)).body.campos).toEqual({
      cuit: 'FORMATO_INVALIDO',
      razonSocial: 'DEMASIADO_CORTO',
      condicionIva: 'VALOR_NO_PERMITIDO',
      puntoVenta: 'FUERA_DE_RANGO',
      alicuotaIvaGeneral: 'FUERA_DE_RANGO',
      montoMaximoTicket: 'FORMATO_INVALIDO',
      montoIdentificacionConsumidorFinal: 'FUERA_DE_RANGO',
    });
  });

  it('no se audita: es un parámetro, como los demás', async () => {
    await editar(DATOS_VALIDOS).expect(200);
    expect(await contexto.orm.em.fork().count(ObjetoAuditoria, {})).toBe(0);
  });

  it('obtenerCompletos falla con DATOS_FISCALES_INCOMPLETOS hasta que se informan el CUIT y la razón social', async () => {
    await expect(contexto.enContexto(() => datosFiscalesService.obtenerCompletos())).rejects.toMatchObject({
      status: 409,
      code: 'DATOS_FISCALES_INCOMPLETOS',
    });
    await editar(DATOS_VALIDOS).expect(200);
    const datos = await contexto.enContexto(() => datosFiscalesService.obtenerCompletos());
    expect(datos.cuit).toBe('30712345671');
    expect(datos.montoMaximoTicket).toBe(15000050);
  });

  describe('Permisos', () => {
    it('quien registra ventas consulta los datos fiscales y no los edita', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:registrar'] });
      cookie = await iniciarSesion(contexto.app, 'vendedor');
      await obtener().expect(200);
      expect((await editar(DATOS_VALIDOS).expect(403)).body.code).toBe('SIN_PERMISO');
    });

    it('responde 403 SIN_PERMISO sin parametros:editar ni ventas:registrar', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'deposito', permisos: ['stock:leer'] });
      cookie = await iniciarSesion(contexto.app, 'deposito');
      expect((await obtener().expect(403)).body.code).toBe('SIN_PERMISO');
    });
  });

  it('decisiones (MEDIO_PAGO): la transferencia se crea sin procesamiento; débito y crédito, con él', async () => {
    await contexto.enContexto(() => mediosPagoService.asegurarCatalogo());
    const medios = await contexto.orm.em.fork().find(MedioPago, {}, { orderBy: { id: 'asc' } });
    expect(Object.fromEntries(medios.map((m) => [m.nombre, m.requiereProcesamiento]))).toEqual({
      EFECTIVO: false,
      DEBITO: true,
      CREDITO: true,
      TRANSFERENCIA: false,
    });
  });
});
