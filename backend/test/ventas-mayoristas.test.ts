import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ClienteMayorista } from '../src/modules/clientes-mayoristas/cliente-mayorista.entity';
import { MovimientoStock, TipoMovimientoStock } from '../src/modules/stock/movimiento-stock.entity';
import { Cuota } from '../src/modules/ventas/cuota.entity';
import { Venta } from '../src/modules/ventas/venta.entity';
import { registrarProveedorDeDescuentos } from '../src/shared/db/descuentos';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

const RUTA = '/api/ventas/mayoristas';

const DIRECCION = {
  calle: 'Av. Pellegrini',
  numero: '1250',
  piso: null,
  departamento: null,
  codigoPostal: 'S2000ABC',
  localidad: 'Rosario',
  provincia: 'SANTA_FE',
};

/** Cliente con $50.000 de límite de crédito y 30 días de plazo de pago. */
const CLIENTE = {
  razonSocial: 'Regalería del Litoral S.R.L.',
  cuit: '20-12345678-6',
  condicionIva: 'RESPONSABLE_INSCRIPTO',
  emailFacturacion: 'facturas@litoral.test',
  limiteCredito: 50000,
  plazoPagoDefault: 30,
  telefono: '0341 455-1234',
  direccionFiscal: DIRECCION,
  direccionEntrega: DIRECCION,
  usuarioId: null,
};

describe('Ventas mayoristas', () => {
  const contexto = usarContextoDePrueba();
  let escenario: EscenarioDeVentas;
  let clienteId: number;
  const hoy = () => diaEnArgentina();

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) =>
    solicitud.set('Cookie', escenario.cookie);
  const crearCliente = async (cambios: Record<string, unknown> = {}) => {
    const { body } = await con(request(contexto.app).post('/api/clientes-mayoristas'))
      .send({ ...CLIENTE, ...cambios })
      .expect(201);
    return body.datos.id as number;
  };
  /** Venta en efectivo de cuatro unidades a $4.000, con precio específico: $16.000. */
  const cuerpo = (cambios: Record<string, unknown> = {}) => ({
    clienteMayoristaId: clienteId,
    medioPago: 'EFECTIVO',
    lineas: [{ varianteId: escenario.variantes[0], cantidad: 4, precioUnitario: 4000 }],
    ...cambios,
  });
  const registrar = (cambios: Record<string, unknown> = {}) => con(request(contexto.app).post(RUTA)).send(cuerpo(cambios));
  const cuenta = async (id = clienteId) =>
    (await con(request(contexto.app).get(`${RUTA}/${id}/cuenta-corriente`)).expect(200)).body.datos;
  const cobrar = (ventaId: number, cuotaId: number, monto: number) =>
    con(request(contexto.app).post(`/api/ventas/${ventaId}/cuotas/${cuotaId}/cobrar`)).send({ monto, medioPago: 'EFECTIVO' });
  /** Deja vencidas las cuotas impagas de una venta. */
  const vencer = (ventaId: number) =>
    contexto.orm.em.fork().nativeUpdate(Cuota, { venta: ventaId, fechaPago: null }, { fechaVencimiento: sumarDias(hoy(), -1) });

  beforeEach(async () => {
    escenario = await prepararEscenarioDeVentas(contexto);
    clienteId = await crearCliente();
  });

  describe('POST /api/ventas/mayoristas', () => {
    it('RNS-VENTA-09 y RNS-CUO-08: registra la venta con precios específicos y sus cuotas pactadas', async () => {
      const { body } = await registrar({
        cuotas: [
          { importe: 6000, fechaVencimiento: hoy(), pagada: true },
          { importe: 10000, fechaVencimiento: sumarDias(hoy(), 45) },
        ],
      }).expect(201);

      expect(body.datos).toMatchObject({
        canal: 'VENTA_MANUAL_MAYORISTA',
        medioPago: 'EFECTIVO',
        // RNS-VENTA-05: sin pedido, la venta se entrega en el acto; el pago de sus cuotas no cambia su estado
        estado: 'ENTREGADA',
        estadoFacturacion: 'PENDIENTE_FACTURACION',
        totalBruto: 16000,
        totalNeto: 16000,
        cliente: 'Regalería del Litoral S.R.L.',
        clienteMayoristaId: clienteId,
        // RNS-VENTA-06: la registra quien tiene la sesión
        vendedor: 'prueba',
        cobroEnProceso: false,
        receptor: {
          cuit: '20123456786',
          razonSocial: 'Regalería del Litoral S.R.L.',
          condicionIva: 'RESPONSABLE_INSCRIPTO',
          tipoDocumento: null,
          numeroDocumento: null,
        },
      });
      expect(body.datos.lineas[0]).toMatchObject({ cantidad: 4, precioUnitarioVendido: 4000, subtotal: 16000 });
      expect(body.datos.cuotas).toEqual([
        expect.objectContaining({
          numeroCuota: 1,
          importe: 6000,
          importeCobrado: 6000,
          saldo: 0,
          fechaVencimiento: hoy(),
          fechaPago: expect.any(String),
          vencida: false,
        }),
        expect.objectContaining({
          numeroCuota: 2,
          importe: 10000,
          importeCobrado: 0,
          saldo: 10000,
          fechaVencimiento: sumarDias(hoy(), 45),
          fechaPago: null,
          vencida: false,
        }),
      ]);
    });

    it('RNS-VMO-01: descuenta el stock con un movimiento de venta mayorista', async () => {
      const { body } = await registrar().expect(201);

      expect(await escenario.disponible(escenario.variantes[0]!)).toBe(6);
      const movimientos = await contexto.orm.em
        .fork()
        .find(MovimientoStock, { lineaVenta: { venta: body.datos.id } });
      expect(movimientos).toHaveLength(1);
      expect(movimientos[0]).toMatchObject({ tipo: TipoMovimientoStock.VENTA_MAYORISTA, cantidad: -4 });
    });

    it('RNS-CUO-08 y RNS-CLI-04: sin cuotas pactadas, una sola cuota vence según el plazo de pago del cliente', async () => {
      const { body } = await registrar().expect(201);

      expect(body.datos.cuotas).toEqual([
        expect.objectContaining({
          numeroCuota: 1,
          importe: 16000,
          saldo: 16000,
          fechaVencimiento: sumarDias(hoy(), 30),
          fechaPago: null,
        }),
      ]);
    });

    it('RNS-CUO-06: con plazo de pago en cero, la venta es de contado y su cuota queda pagada', async () => {
      clienteId = await crearCliente({ cuit: '30-71234567-1', limiteCredito: 0, plazoPagoDefault: 0 });
      const { body } = await registrar().expect(201);

      expect(body.datos.cuotas).toEqual([
        expect.objectContaining({ importe: 16000, saldo: 0, fechaVencimiento: hoy(), fechaPago: expect.any(String) }),
      ]);
      expect((await cuenta()).deuda).toBe(0);
    });

    it('RNS-CUO-02: rechaza las cuotas cuya suma no coincide con el total de la venta', async () => {
      const { body } = await registrar({
        cuotas: [
          { importe: 6000, fechaVencimiento: hoy() },
          { importe: 9999.99, fechaVencimiento: sumarDias(hoy(), 30) },
        ],
      }).expect(409);

      expect(body).toMatchObject({ code: 'VENTA_CUOTAS_NO_COINCIDEN', campos: { cuotas: 'VENTA_CUOTAS_NO_COINCIDEN' } });
      expect(await contexto.orm.em.fork().count(Venta)).toBe(0);
      expect(await escenario.disponible(escenario.variantes[0]!)).toBe(10);
    });

    it('RNS-CUO-08: rechaza un vencimiento anterior al día de la venta o al de la cuota anterior', async () => {
      const pasada = await registrar({ cuotas: [{ importe: 16000, fechaVencimiento: sumarDias(hoy(), -1) }] }).expect(409);
      expect(pasada.body.campos).toEqual({ 'cuotas.0.fechaVencimiento': 'VENTA_VENCIMIENTO_INVALIDO' });

      const desordenada = await registrar({
        cuotas: [
          { importe: 8000, fechaVencimiento: sumarDias(hoy(), 60) },
          { importe: 8000, fechaVencimiento: sumarDias(hoy(), 30) },
        ],
      }).expect(409);
      expect(desordenada.body.campos).toEqual({ 'cuotas.1.fechaVencimiento': 'VENTA_VENCIMIENTO_INVALIDO' });
    });

    it('RNS-CLI-03 y RNS-VENTA-09: rechaza la venta que supera el crédito disponible del cliente', async () => {
      // Límite de $50.000: tres ventas de $16.000 entran y la cuarta lo supera
      await escenario.ajustar(escenario.variantes[0]!, 10);
      for (let i = 0; i < 3; i += 1) await registrar().expect(201);

      const { body } = await registrar().expect(409);
      expect(body.code).toBe('VENTA_LIMITE_DE_CREDITO_SUPERADO');
      expect(await contexto.orm.em.fork().count(Venta)).toBe(3);
    });

    it('RNS-CLI-03: registra la venta que supera el crédito con la autorización expresa', async () => {
      await escenario.ajustar(escenario.variantes[0]!, 10);
      for (let i = 0; i < 3; i += 1) await registrar().expect(201);

      await registrar({ autorizaExcesoCredito: true }).expect(201);
      expect(await cuenta()).toMatchObject({ deuda: 64000, creditoDisponible: 0 });
    });

    it('RNS-CLI-03: lo que se cobra al registrar la venta no consume crédito', async () => {
      clienteId = await crearCliente({ cuit: '30-71234567-1', limiteCredito: 10000 });

      await registrar().expect(409);
      await registrar({
        cuotas: [
          { importe: 6000, fechaVencimiento: hoy(), pagada: true },
          { importe: 10000, fechaVencimiento: sumarDias(hoy(), 30) },
        ],
      }).expect(201);
    });

    it('RNS-CLI-05: rechaza la venta a un cliente con una cuota vencida sin pagar, aun con autorización', async () => {
      const { body: primera } = await registrar().expect(201);
      await vencer(primera.datos.id);

      const { body } = await registrar({ autorizaExcesoCredito: true }).expect(409);
      expect(body).toMatchObject({
        code: 'VENTA_CLIENTE_SUSPENDIDO',
        campos: { clienteMayoristaId: 'VENTA_CLIENTE_SUSPENDIDO' },
      });
    });

    it('RNS-CLI-05: rechaza la venta a un cliente inactivo o inexistente', async () => {
      await contexto.orm.em.fork().nativeUpdate(ClienteMayorista, { id: clienteId }, { activo: false });

      expect((await registrar().expect(409)).body.code).toBe('VENTA_CLIENTE_NO_DISPONIBLE');
      expect((await registrar({ clienteMayoristaId: 999999 }).expect(409)).body.code).toBe('VENTA_CLIENTE_NO_DISPONIBLE');
    });

    it('Decisión CLIENTE_MAYORISTA: rechaza la venta a un cliente sin condición frente al IVA', async () => {
      await contexto.orm.em.fork().nativeUpdate(ClienteMayorista, { id: clienteId }, { condicionIva: null });

      expect((await registrar().expect(409)).body.code).toBe('VENTA_CLIENTE_SIN_CONDICION_IVA');
    });

    it('RNS-CUO-03 y decisión VENTA: no admite un medio de pago que requiere procesamiento', async () => {
      const { body } = await registrar({ medioPago: 'CREDITO' }).expect(409);

      expect(body).toMatchObject({
        code: 'VENTA_MEDIO_DE_PAGO_NO_ADMITIDO',
        campos: { medioPago: 'VENTA_MEDIO_DE_PAGO_NO_ADMITIDO' },
      });
    });

    it('RNS-VENTA-15: admite el envío que define quien registra la venta, aunque el canal no lleve pedido', async () => {
      const { body } = await registrar({ totalEnvio: 1500 }).expect(201);

      expect(body.datos).toMatchObject({ totalEnvio: 1500, totalNeto: 17500 });
      expect(body.datos.cuotas[0].importe).toBe(17500);
    });

    it('RNS-VMO-03: no registra la venta si el stock no alcanza', async () => {
      const { body } = await registrar({
        lineas: [{ varianteId: escenario.variantes[1], cantidad: 4, precioUnitario: 4000 }],
      }).expect(409);

      expect(body.code).toBe('VENTA_STOCK_INSUFICIENTE');
      expect(await contexto.orm.em.fork().count(Venta)).toBe(0);
    });

    it('valida el cuerpo y exige el permiso de administrar mayoristas', async () => {
      const { body } = await registrar({ clienteMayoristaId: 0, cuotas: [], canal: 'MOSTRADOR' }).expect(400);
      expect(body.campos).toMatchObject({
        clienteMayoristaId: 'FUERA_DE_RANGO',
        cuotas: 'DEMASIADO_CORTO',
        canal: 'CAMPO_NO_PERMITIDO',
      });

      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:registrar', 'ventas:leer'] });
      const vendedor = await iniciarSesion(contexto.app, 'vendedor');
      await request(contexto.app).post(RUTA).set('Cookie', vendedor).send(cuerpo()).expect(403);
      await request(contexto.app).get(`${RUTA}/${clienteId}/cuenta-corriente`).set('Cookie', vendedor).expect(403);
    });

    it('la venta mayorista se factura con el cliente como receptor', async () => {
      const { body: venta } = await registrar().expect(201);
      const { body } = await con(request(contexto.app).post('/api/comprobantes/facturar'))
        .send({ ventaId: venta.datos.id })
        .expect(201);

      expect(body.datos).toMatchObject({
        tipo: 'FACTURA',
        cuitReceptor: '20123456786',
        razonSocialReceptor: 'Regalería del Litoral S.R.L.',
        condicionIvaReceptor: 'RESPONSABLE_INSCRIPTO',
        importeTotal: 16000,
      });
    });
  });

  describe('Descuentos vigentes', () => {
    it('la venta mayorista no aplica las promociones: lleva solo el descuento que se indica', async () => {
      const quitar = registrarProveedorDeDescuentos({
        modulo: 'prueba',
        vigentes: async (lineas) => lineas.map(() => ({ nombre: 'Semana de la cristalería', porcentaje: 15 })),
      });
      try {
        const { body } = await registrar().expect(201);
        expect(body.datos.totalDescuentos).toBe(0);
        for (const linea of body.datos.lineas) expect(linea.descuentoAplicado).toBe(0);
      } finally {
        quitar();
      }
    });
  });

  describe('GET /api/ventas/mayoristas/:id/cuenta-corriente', () => {
    it('RNS-CLI-07: informa la deuda, el crédito disponible y las cuotas impagas del cliente', async () => {
      const { body: venta } = await registrar({
        cuotas: [
          { importe: 6000, fechaVencimiento: hoy(), pagada: true },
          { importe: 4000, fechaVencimiento: sumarDias(hoy(), 60) },
          { importe: 6000, fechaVencimiento: sumarDias(hoy(), 90) },
        ],
      }).expect(201);
      await registrar({ lineas: [{ varianteId: escenario.variantes[1], cantidad: 1 }] }).expect(201);

      const datos = await cuenta();
      expect(datos).toMatchObject({
        clienteMayoristaId: clienteId,
        razonSocial: 'Regalería del Litoral S.R.L.',
        cuit: '20123456786',
        activo: true,
        condicionIva: 'RESPONSABLE_INSCRIPTO',
        plazoPagoDefault: 30,
        limiteCredito: 50000,
        // 4.000 + 6.000 de la primera venta y 4.500 de la segunda, al precio vigente
        deuda: 14500,
        creditoDisponible: 35500,
        suspendido: false,
      });
      // De la que vence primero a la que vence última
      expect(datos.cuotasPendientes.map((c: { importe: number }) => c.importe)).toEqual([4500, 4000, 6000]);
      expect(datos.cuotasPendientes[1]).toEqual({
        id: expect.any(Number),
        ventaId: venta.datos.id,
        venta: venta.datos.numero,
        numeroCuota: 2,
        cuotasDeLaVenta: 3,
        importe: 4000,
        importeCobrado: 0,
        importeAcreditado: 0,
        saldo: 4000,
        fechaVencimiento: sumarDias(hoy(), 60),
        vencida: false,
      });
    });

    it('RNS-CLI-07: la deuda no cuenta las cuotas de las ventas canceladas', async () => {
      const { body: venta } = await registrar().expect(201);
      expect((await cuenta()).deuda).toBe(16000);

      await con(request(contexto.app).post(`/api/ventas/${venta.datos.id}/cancelar`)).expect(200);

      expect(await cuenta()).toMatchObject({ deuda: 0, creditoDisponible: 50000, cuotasPendientes: [] });
      expect(await escenario.disponible(escenario.variantes[0]!)).toBe(10);
    });

    it('RNS-CLI-05: informa la suspensión del cliente con una cuota vencida sin pagar', async () => {
      const { body: venta } = await registrar().expect(201);
      await vencer(venta.datos.id);

      const datos = await cuenta();
      expect(datos.suspendido).toBe(true);
      expect(datos.cuotasPendientes[0].vencida).toBe(true);
    });

    it('responde 404 NO_ENCONTRADO si el cliente no existe', async () => {
      await con(request(contexto.app).get(`${RUTA}/999999/cuenta-corriente`)).expect(404);
    });
  });

  describe('POST /api/ventas/:id/cuotas/:cuotaId/cobrar', () => {
    let ventaId: number;
    let cuotaId: number;

    beforeEach(async () => {
      const { body } = await registrar().expect(201);
      ventaId = body.datos.id;
      cuotaId = body.datos.cuotas[0].id;
    });

    it('RNS-CUO-04: el cobro del saldo deja la cuota pagada con su fecha de pago', async () => {
      const { body } = await cobrar(ventaId, cuotaId, 16000).expect(200);

      expect(body.datos.cuotas[0]).toMatchObject({
        importeCobrado: 16000,
        saldo: 0,
        fechaPago: expect.any(String),
        vencida: false,
      });
      // El pago de las cuotas no cambia el estado de la venta (RNS-VENTA-05)
      expect(body.datos.estado).toBe('ENTREGADA');
      expect(await cuenta()).toMatchObject({ deuda: 0, creditoDisponible: 50000 });
    });

    it('CUU7.5, camino 1.a: un monto menor registra el cobro parcial sin marcar la cuota como pagada', async () => {
      const { body } = await cobrar(ventaId, cuotaId, 6000.5).expect(200);

      expect(body.datos.cuotas[0]).toMatchObject({ importeCobrado: 6000.5, saldo: 9999.5, fechaPago: null });
      expect((await cuenta()).deuda).toBe(9999.5);

      const final = await cobrar(ventaId, cuotaId, 9999.5).expect(200);
      expect(final.body.datos.cuotas[0]).toMatchObject({ importeCobrado: 16000, saldo: 0, fechaPago: expect.any(String) });
    });

    it('rechaza un monto mayor que el saldo de la cuota', async () => {
      await cobrar(ventaId, cuotaId, 6000).expect(200);
      const { body } = await cobrar(ventaId, cuotaId, 10000.01).expect(409);

      expect(body).toMatchObject({ code: 'VENTA_COBRO_SUPERA_SALDO', campos: { monto: 'VENTA_COBRO_SUPERA_SALDO' } });
    });

    it('rechaza el cobro de una cuota ya pagada', async () => {
      await cobrar(ventaId, cuotaId, 16000).expect(200);

      expect((await cobrar(ventaId, cuotaId, 1).expect(409)).body.code).toBe('VENTA_CUOTA_PAGADA');
    });

    it('RNS-CLI-05: el cobro de la cuota vencida levanta la suspensión del cliente', async () => {
      await vencer(ventaId);
      await registrar().expect(409);

      // El cobro parcial no regulariza la situación: la cuota sigue vencida
      await cobrar(ventaId, cuotaId, 1000).expect(200);
      expect((await cuenta()).suspendido).toBe(true);

      await cobrar(ventaId, cuotaId, 15000).expect(200);
      expect((await cuenta()).suspendido).toBe(false);
      await registrar().expect(201);
    });

    it('no admite el cobro de una cuota de una venta cancelada ni de una venta que no es mayorista', async () => {
      await con(request(contexto.app).post(`/api/ventas/${ventaId}/cancelar`)).expect(200);
      expect((await cobrar(ventaId, cuotaId, 100).expect(409)).body.code).toBe('VENTA_CUOTA_NO_COBRABLE');

      const { body: mostrador } = await escenario.registrar().expect(201);
      const respuesta = await cobrar(mostrador.datos.id, mostrador.datos.cuotas[0].id, 100).expect(409);
      expect(respuesta.body.code).toBe('VENTA_CUOTA_NO_COBRABLE');
    });

    it('responde 404 si la cuota no es de la venta, 400 con un monto inválido y 403 sin el permiso', async () => {
      const { body: otra } = await registrar().expect(201);
      await cobrar(ventaId, otra.datos.cuotas[0].id, 100).expect(404);

      expect((await cobrar(ventaId, cuotaId, 0).expect(400)).body.campos).toEqual({ monto: 'FUERA_DE_RANGO' });

      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedor', permisos: ['ventas:registrar', 'ventas:leer'] });
      const vendedor = await iniciarSesion(contexto.app, 'vendedor');
      await request(contexto.app)
        .post(`/api/ventas/${ventaId}/cuotas/${cuotaId}/cobrar`)
        .set('Cookie', vendedor)
        .send({ monto: 100, medioPago: 'EFECTIVO' })
        .expect(403);
    });
  });

  it('una venta de contado registra lo cobrado en su cuota', async () => {
    const { body } = await escenario.registrar().expect(201);

    expect(body.datos.cuotas[0]).toMatchObject({ importe: 9000, importeCobrado: 9000, saldo: 0 });
    const cuota = await contexto.orm.em.fork().findOneOrFail(Cuota, { venta: body.datos.id });
    expect(cuota.importeCobrado).toBe(900000);
  });

  it('CUU7.4: con mayoristas:administrar consulta las variantes, los medios de pago y los datos fiscales', async () => {
    await crearUsuario(contexto.orm, { nombreUsuario: 'cuentas', permisos: ['mayoristas:administrar'] });
    const cuentas = await iniciarSesion(contexto.app, 'cuentas');

    await request(contexto.app).get('/api/stock').set('Cookie', cuentas).expect(200);
    await request(contexto.app).get('/api/medios-de-pago').set('Cookie', cuentas).expect(200);
    await request(contexto.app).get('/api/datos-fiscales').set('Cookie', cuentas).expect(200);
    // El detalle del stock y la edición de los parámetros conservan su permiso
    await request(contexto.app).get('/api/stock/resumen').set('Cookie', cuentas).expect(403);
    await request(contexto.app).put('/api/datos-fiscales').set('Cookie', cuentas).send({}).expect(403);
  });
});
