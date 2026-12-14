import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { NombreCanalVenta } from '../src/modules/canales-venta/canal-venta.entity';
import { Comprobante } from '../src/modules/comprobantes/comprobante.entity';
import { pagosService } from '../src/modules/pagos/pagos.service';
import { Bulto } from '../src/modules/pedidos/bulto.entity';
import { EstadoPedido, Pedido } from '../src/modules/pedidos/pedido.entity';
import { PoliticaDevolucion } from '../src/modules/politica-devolucion/politica-devolucion.entity';
import { politicaDevolucionService } from '../src/modules/politica-devolucion/politica-devolucion.service';
import { TarifaEnvio } from '../src/modules/tarifas-envio/tarifa-envio.entity';
import { tarifasEnvioService } from '../src/modules/tarifas-envio/tarifas-envio.service';
import { ProductoVariante } from '../src/modules/productos/producto-variante.entity';
import { MovimientoStock } from '../src/modules/stock/movimiento-stock.entity';
import { LineaVenta } from '../src/modules/ventas/linea-venta.entity';
import { EstadoVenta, Venta } from '../src/modules/ventas/venta.entity';
import { registrarProveedorDeDescuentos } from '../src/shared/db/descuentos';
import { registrarManejadorDeVenta } from '../src/shared/db/eventos-venta';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { ApiError } from '../src/shared/http/api-error';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { cambiarCanal, cambiarFiscales, ENTREGA, prepararEscenarioDeVentas, type EscenarioDeVentas } from './apoyo/ventas';

const HORA = 60 * 60 * 1000;

describe('Edición de ventas', () => {
  const contexto = usarContextoDePrueba();
  let e: EscenarioDeVentas;
  const quitar: (() => void)[] = [];

  beforeEach(async () => {
    e = await prepararEscenarioDeVentas(contexto);
  });
  afterEach(() => {
    while (quitar.length) quitar.pop()!();
    vi.restoreAllMocks();
  });

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', e.cookie);
  /** Edición de la venta de mostrador del escenario: dos unidades a $4.500 en efectivo, con los cambios indicados. */
  const editar = (ventaId: number, cambios: Record<string, unknown> = {}, cookie = e.cookie) =>
    request(contexto.app)
      .put(`/api/ventas/${ventaId}`)
      .set('Cookie', cookie)
      .send({
        version: 0,
        motivo: 'Se cargó una cantidad incorrecta.',
        medioPago: 'EFECTIVO',
        lineas: [{ varianteId: e.variantes[0], cantidad: 2 }],
        ...cambios,
      });
  const registrar = async (cambios: Record<string, unknown> = {}) =>
    (await e.registrar(cambios).expect(201)).body.datos as { id: number; [campo: string]: never };
  const una = (cantidad: number, resto: Record<string, unknown> = {}) => ({
    lineas: [{ varianteId: e.variantes[0], cantidad, ...resto }],
  });
  const cambiarVenta = (ventaId: number, cambios: object) =>
    contexto.orm.em.fork().nativeUpdate(Venta, { id: ventaId }, cambios);
  const movimientosDe = (ventaId: number) =>
    contexto.orm.em
      .fork()
      .find(MovimientoStock, { lineaVenta: { venta: ventaId } }, { orderBy: { id: 'asc' }, populate: ['variante'] });

  describe('Venta cobrada', () => {
    it('modifica la cantidad, recalcula los importes y conserva el número y la fecha', async () => {
      const venta = await registrar(una(3));
      const { body } = await editar(venta.id, una(2)).expect(200);
      expect(body.datos).toMatchObject({
        id: venta.id,
        numero: venta.numero,
        fecha: venta.fecha,
        estado: 'ENTREGADA',
        totalNeto: 9000,
        totalImpuestos: 1561.98,
        unidades: 2,
        version: 1,
      });
      expect(body.datos.lineas).toHaveLength(1);
      expect(body.datos.lineas[0]).toMatchObject({ cantidad: 2, precioUnitarioVendido: 4500, subtotal: 9000 });
    });

    it('registra solo el movimiento de la diferencia, con su motivo', async () => {
      const venta = await registrar(una(3));
      expect(await e.disponible(e.variantes[0]!)).toBe(7);
      await editar(venta.id, una(2)).expect(200);
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
      await editar(venta.id, { ...una(6), version: 1 }).expect(200);
      expect(await e.disponible(e.variantes[0]!)).toBe(4);

      expect((await movimientosDe(venta.id)).map((m) => [m.tipo, m.cantidad, m.motivo])).toEqual([
        ['VENTA_MOSTRADOR', -3, null],
        ['REVERSION_VENTA', 1, `Edición de la venta ${venta.numero}`],
        ['VENTA_MOSTRADOR', -4, `Edición de la venta ${venta.numero}`],
      ]);
    });

    it('cambia un producto por otro: devuelve el stock de uno y descuenta el del otro', async () => {
      const venta = await registrar();
      const { body } = await editar(venta.id, { lineas: [{ varianteId: e.variantes[1], cantidad: 1 }] }).expect(200);
      expect(body.datos.lineas).toHaveLength(1);
      expect(body.datos.lineas[0].varianteId).toBe(e.variantes[1]);
      expect(body.datos.unidades).toBe(1);
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
      expect(await e.disponible(e.variantes[1]!)).toBe(2);

      // La línea quitada conserva sus movimientos, queda CANCELADA y no se muestra
      const quitada = await contexto.orm.em.fork().findOneOrFail(LineaVenta, { venta: venta.id, quitada: true });
      expect(quitada.estado).toBe('CANCELADA');
      // Puede volver a agregarse
      const otra = await editar(venta.id, { ...una(1), version: 1 }).expect(200);
      expect(otra.body.datos.lineas).toHaveLength(1);
    });

    it('RNS-VMO-03: rechaza la edición si el stock no alcanza y no modifica nada', async () => {
      const venta = await registrar();
      const { body } = await editar(venta.id, una(11)).expect(409);
      expect(body).toMatchObject({ code: 'VENTA_STOCK_INSUFICIENTE', campos: { 'lineas.0.cantidad': 'VENTA_STOCK_INSUFICIENTE' } });
      const actual = (await e.obtener(venta.id)).body.datos;
      expect(actual).toMatchObject({ totalNeto: 9000, version: 0, unidades: 2 });
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
    });

    it('RNS-CUO-02: la cuota toma el nuevo total, conserva lo cobrado e informa la diferencia', async () => {
      const venta = await registrar(una(3));
      const menos = (await editar(venta.id, una(2)).expect(200)).body.datos;
      expect(menos).toMatchObject({ cobrado: 13500, diferenciaDeCobro: -4500 });
      expect(menos.cuotas).toHaveLength(1);
      expect(menos.cuotas[0]).toMatchObject({ importe: 9000, importeCobrado: 13500, saldo: 0 });
      expect(menos.cuotas[0].fechaPago).not.toBeNull();

      const mas = (await editar(venta.id, { ...una(4), version: 1 }).expect(200)).body.datos;
      expect(mas).toMatchObject({ cobrado: 13500, diferenciaDeCobro: 4500, totalNeto: 18000 });
    });

    it('corrige el ticket: mismo número, importes nuevos, archivo nuevo y sin nota de crédito', async () => {
      const venta = await registrar(una(3));
      const ticket = (venta.comprobantes as unknown as { id: number; numeroCompleto: string }[])[0]!;
      const archivo = () => con(request(contexto.app).get(`/api/comprobantes/${ticket.id}/archivo`)).expect(200);
      await archivo();
      const clave = (await contexto.orm.em.fork().findOneOrFail(Comprobante, ticket.id)).archivoPdf;
      expect(clave).toBeTruthy();

      const { body } = await editar(venta.id, {
        ...una(2),
        receptor: { razonSocial: 'Marta Quiroga', tipoDocumento: 'DNI', numeroDocumento: '24118903' },
      }).expect(200);
      expect(body.datos.comprobantes).toHaveLength(1);
      expect(body.datos.comprobantes[0]).toMatchObject({ numeroCompleto: ticket.numeroCompleto, importeTotal: 9000 });
      const corregido = await contexto.orm.em.fork().findOneOrFail(Comprobante, ticket.id);
      expect(corregido).toMatchObject({ razonSocialReceptor: 'Marta Quiroga', archivoPdf: null, importeIva: 156198 });
      expect(corregido.fechaCorreccion).toBeInstanceOf(Date);
      await archivo();
      expect((await contexto.orm.em.fork().findOneOrFail(Comprobante, ticket.id)).archivoPdf).not.toBe(clave);
    });

    it('guarda el historial con el motivo, el usuario y cada dato modificado', async () => {
      const venta = await registrar(una(3));
      const { body } = await editar(venta.id, {
        lineas: [
          { varianteId: e.variantes[0], cantidad: 2, precioUnitario: 4000 },
          { varianteId: e.variantes[1], cantidad: 1 },
        ],
        medioPago: 'TRANSFERENCIA',
      }).expect(200);
      expect(body.datos.ediciones).toHaveLength(1);
      expect(body.datos.ediciones[0]).toMatchObject({
        usuario: 'prueba',
        motivo: 'Se cargó una cantidad incorrecta.',
        totalAnterior: 13500,
        totalNuevo: 12500,
        cambios: [
          { dato: 'Cantidad', detalle: 'Copa de vino Rigolleau (Ámbar, 350 ml)', anterior: '3', nuevo: '2' },
          {
            dato: 'Precio por unidad',
            detalle: 'Copa de vino Rigolleau (Ámbar, 350 ml)',
            anterior: '$4.500',
            nuevo: '$4.000',
          },
          {
            dato: 'Producto agregado',
            detalle: 'Copa de vino Rigolleau (Transparente, 350 ml)',
            anterior: null,
            nuevo: '1 unidad a $4.500',
          },
          { dato: 'Medio de pago', detalle: null, anterior: 'Efectivo', nuevo: 'Transferencia' },
          { dato: 'Total', detalle: null, anterior: '$13.500', nuevo: '$12.500' },
        ],
      });
    });

    it('audita los cambios de la venta, de sus líneas y de su cuota, uno por campo', async () => {
      const venta = await registrar(una(3));
      await editar(venta.id, una(2)).expect(200);
      const registros = await contexto.orm.em
        .fork()
        .find(ObjetoAuditoria, { entidad: { $in: ['VENTA', 'LINEA_VENTA', 'CUOTA'] } }, { populate: ['usuario'] });
      const motivos = registros.map((r) => `${r.entidad} ${r.motivoSistema}`);
      expect(motivos).toEqual(
        expect.arrayContaining([
          'VENTA MODIFICACION_total_neto_FROM_13500.00_TO_9000.00',
          'LINEA_VENTA MODIFICACION_cantidad_FROM_3_TO_2',
          'CUOTA MODIFICACION_importe_FROM_13500.00_TO_9000.00',
        ]),
      );
      expect(registros.every((r) => r.usuario.nombreUsuario === 'prueba' && r.accion === 'MODIFICACION')).toBe(true);

      // El cobro, la facturación y la cancelación de una venta siguen sin auditarse (RNS-AUD-05)
      await con(request(contexto.app).post(`/api/ventas/${venta.id}/cancelar`)).expect(200);
      expect(await contexto.orm.em.fork().count(ObjetoAuditoria, { entidad: 'VENTA' })).toBe(
        registros.filter((r) => r.entidad === 'VENTA').length,
      );
    });

    it('se edita hasta 72 horas después de completarse', async () => {
      const venta = await registrar();
      const detalle = (await e.obtener(venta.id)).body.datos;
      expect(detalle.edicion).toMatchObject({ editable: true, motivo: null });
      expect(new Date(detalle.edicion.hasta).getTime()).toBeGreaterThan(Date.now() + 71 * HORA);

      await cambiarVenta(venta.id, { fechaCompletada: new Date(Date.now() - 71 * HORA) });
      await editar(venta.id, una(1)).expect(200);
      await cambiarVenta(venta.id, { fechaCompletada: new Date(Date.now() - 73 * HORA) });
      const { body } = await editar(venta.id, { ...una(3), version: 1 }).expect(409);
      expect(body.code).toBe('VENTA_EDICION_PLAZO_VENCIDO');
      expect((await e.obtener(venta.id)).body.datos.edicion).toEqual({
        editable: false,
        motivo: 'PLAZO_VENCIDO',
        hasta: null,
      });
      // Una venta anterior al atributo toma la fecha de su pago
      await cambiarVenta(venta.id, { fechaCompletada: null });
      expect((await e.obtener(venta.id)).body.datos.edicion.editable).toBe(true);
    });

    it('corrige el medio de pago, salvo a uno que requiere procesar el cobro', async () => {
      const venta = await registrar();
      const { body } = await editar(venta.id, { medioPago: 'DEBITO' }).expect(409);
      expect(body).toMatchObject({ code: 'VENTA_MEDIO_REQUIERE_COBRO', campos: { medioPago: 'VENTA_MEDIO_REQUIERE_COBRO' } });
      const ok = await editar(venta.id, { medioPago: 'TRANSFERENCIA' }).expect(200);
      expect(ok.body.datos).toMatchObject({ medioPago: 'TRANSFERENCIA', cobrado: 9000, diferenciaDeCobro: 0 });
    });

    it('no modifica el medio de pago que cobró el procesador y, al cancelarla, reintegra lo cobrado', async () => {
      const { id } = await registrar({ ...una(3), medioPago: 'DEBITO' });
      await con(request(contexto.app).post(`/api/ventas/${id}/confirmar-cobro`)).expect(200);
      const rechazo = await editar(id, una(2)).expect(409);
      expect(rechazo.body.code).toBe('VENTA_MEDIO_DE_PAGO_FIJO');
      await editar(id, { ...una(2), medioPago: 'DEBITO' }).expect(200);

      const reintegrar = vi.spyOn(pagosService, 'reintegrar');
      await con(request(contexto.app).post(`/api/ventas/${id}/cancelar`)).expect(200);
      expect(reintegrar).toHaveBeenCalledWith(expect.any(String), 1_350_000);
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
    });

    it('cancela una venta editada sin reversar las líneas quitadas', async () => {
      const venta = await registrar();
      await editar(venta.id, { lineas: [{ varianteId: e.variantes[1], cantidad: 1 }] }).expect(200);
      const { body } = await con(request(contexto.app).post(`/api/ventas/${venta.id}/cancelar`)).expect(200);
      expect(body.datos.lineas).toHaveLength(1);
      expect(body.datos.comprobantes.map((c: { importeTotal: number }) => c.importeTotal)).toEqual([4500, 4500]);
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
      expect(await e.disponible(e.variantes[1]!)).toBe(3);
    });

    it('agregar la entrega deja la venta completada con su pedido; quitarla, entregada', async () => {
      const mostrador = await registrar();
      const sinEnvio = await editar(mostrador.id, { entrega: ENTREGA }).expect(409);
      expect(sinEnvio.body.code).toBe('VENTA_ENVIO_NO_CORRESPONDE');

      const { id } = await registrar({ canal: 'REDES_SOCIALES' });
      const con1 = (await editar(id, { entrega: ENTREGA, totalEnvio: 1500 }).expect(200)).body.datos;
      expect(con1).toMatchObject({ estado: 'COMPLETADA', totalEnvio: 1500, totalNeto: 10500 });
      expect(con1.entrega.direccion.localidad).toBe('Rosario');
      const falta = await editar(id, { totalEnvio: 1500, version: 1 }).expect(409);
      expect(falta.body.code).toBe('VENTA_ENVIO_SIN_ENTREGA');
      const sin = (await editar(id, { version: 1 }).expect(200)).body.datos;
      expect(sin).toMatchObject({ estado: 'ENTREGADA', totalEnvio: 0, entrega: null });
    });

    it('modifica el correo electrónico y el documento del destinatario, y los informa en el historial', async () => {
      const { id } = await registrar({ canal: 'REDES_SOCIALES', entrega: ENTREGA });
      const entrega = { ...ENTREGA, emailDestinatario: 'lucia@ejemplo.test', tipoDocumento: 'DNI', numeroDocumento: '30111222' };
      const { body } = await editar(id, { entrega }).expect(200);
      expect(body.datos.entrega).toMatchObject(entrega);
      expect(JSON.stringify(body.datos.ediciones)).toContain('DNI 30111222');
    });

    it('conserva el IVA y los precios registrados aunque cambien el producto o los datos fiscales', async () => {
      const venta = await registrar();
      await cambiarFiscales(contexto, { alicuotaIvaGeneral: 10.5, preciosIncluyenIva: false });
      await con(request(contexto.app).post(`/api/productos/${e.productoId}/precios`)).send({ importe: 9999 });
      const { body } = await editar(venta.id, una(1)).expect(200);
      expect(body.datos).toMatchObject({ totalNeto: 4500, preciosIncluyenIva: true });
      expect(body.datos.lineas[0]).toMatchObject({ precioUnitarioVendido: 4500, alicuotaIva: 21 });
    });

    it('conserva un producto inactivo sin superar la cantidad registrada', async () => {
      const venta = await registrar();
      await contexto.orm.em.fork().nativeUpdate(ProductoVariante, { id: e.variantes[0] }, { activo: false });
      await editar(venta.id, una(1)).expect(200);
      const { body } = await editar(venta.id, { ...una(2), version: 1 }).expect(409);
      expect(body.code).toBe('VENTA_VARIANTE_INACTIVA');
    });

    it('la línea agregada lleva el descuento vigente y la que se conserva, el registrado', async () => {
      quitar.push(
        registrarProveedorDeDescuentos({
          modulo: 'prueba',
          vigentes: async (consultas) => consultas.map(() => ({ nombre: 'Promoción', porcentaje: 10 })),
        }),
      );
      const venta = await registrar({ lineas: [{ varianteId: e.variantes[0], cantidad: 2, descuentoAplicado: 0 }] });
      const { body } = await editar(venta.id, {
        lineas: [
          { varianteId: e.variantes[0], cantidad: 1 },
          { varianteId: e.variantes[1], cantidad: 1 },
        ],
      }).expect(200);
      expect(body.datos.lineas.map((l: { descuentoAplicado: number }) => l.descuentoAplicado)).toEqual([0, 10]);
    });
  });

  describe('Venta pendiente', () => {
    it('se edita sin plazo, sin mover el stock, y elimina la línea quitada', async () => {
      vi.spyOn(pagosService, 'consultarEstado').mockResolvedValue(null);
      const { id } = await registrar({ medioPago: 'DEBITO' });
      const enProceso = await editar(id, una(1)).expect(409);
      expect(enProceso.body.code).toBe('VENTA_COBRO_EN_PROCESO');

      await con(request(contexto.app).post(`/api/ventas/${id}/confirmar-cobro`)).expect(409);
      await cambiarVenta(id, { fechaVenta: new Date(Date.now() - 500 * HORA) });
      const { body } = await editar(id, { lineas: [{ varianteId: e.variantes[1], cantidad: 2 }], medioPago: 'DEBITO' }).expect(200);
      expect(body.datos).toMatchObject({ estado: 'PENDIENTE', totalNeto: 9000, cobrado: 0, diferenciaDeCobro: 0 });
      expect(body.datos.edicion).toEqual({ editable: true, motivo: null, hasta: null });
      expect(await contexto.orm.em.fork().count(LineaVenta, { venta: id })).toBe(1);
      const stock = await con(request(contexto.app).get(`/api/stock?varianteIds=${e.variantes[1]}`)).expect(200);
      expect(stock.body.datos[0]).toMatchObject({ disponible: 3, pendientePago: 2 });
      expect(await movimientosDe(id)).toHaveLength(0);

      // El cobro posterior descuenta lo que quedó en la venta
      await con(request(contexto.app).post(`/api/ventas/${id}/cambiar-medio-de-pago`)).send({ medioPago: 'EFECTIVO' }).expect(200);
      expect(await e.disponible(e.variantes[1]!)).toBe(1);
      expect(await e.disponible(e.variantes[0]!)).toBe(10);
    });
  });

  describe('Ventas que no se editan', () => {
    it('facturada, con factura pendiente, cancelada, con devoluciones o con el pedido entregado', async () => {
      const codigo = async (id: number) => (await editar(id, una(1)).expect(409)).body.code;

      const facturada = await registrar();
      await con(request(contexto.app).post('/api/comprobantes/facturar')).send({ ventaId: facturada.id }).expect(201);
      expect(await codigo(facturada.id)).toBe('VENTA_EDICION_FACTURADA');
      await contexto.orm.em
        .fork()
        .nativeUpdate(Comprobante, { venta: facturada.id, tipo: 'FACTURA' as never }, { tipoAutorizacion: 'SIN_AUTORIZACION' as never });
      expect(await codigo(facturada.id)).toBe('VENTA_EDICION_FACTURA_PENDIENTE');

      const venta = await registrar();
      await cambiarVenta(venta.id, { estado: EstadoVenta.DEVOLUCION_PARCIAL });
      expect(await codigo(venta.id)).toBe('VENTA_EDICION_CON_DEVOLUCIONES');
      await cambiarVenta(venta.id, { estado: EstadoVenta.CANCELADA });
      expect(await codigo(venta.id)).toBe('VENTA_EDICION_CANCELADA');

      const conEnvio = await registrar({ canal: 'REDES_SOCIALES', entrega: ENTREGA });
      await cambiarVenta(conEnvio.id, { estado: EstadoVenta.ENTREGADA });
      expect(await codigo(conEnvio.id)).toBe('VENTA_EDICION_PEDIDO_ENTREGADO');
    });

    it('rechaza la edición cargada antes de otra, la que no cambia nada y la que no informa el motivo', async () => {
      const venta = await registrar();
      expect((await editar(venta.id).expect(409)).body.code).toBe('VENTA_EDICION_SIN_CAMBIOS');
      await editar(venta.id, una(1)).expect(200);
      expect((await editar(venta.id, una(3)).expect(409)).body.code).toBe('VENTA_MODIFICADA');
      expect((await editar(venta.id, { motivo: ' ' }).expect(400)).body.campos).toEqual({ motivo: 'DEMASIADO_CORTO' });
    });

    it('exige el permiso de editar ventas', async () => {
      const venta = await registrar();
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar', 'ventas:cancelar'] });
      await editar(venta.id, una(1), await iniciarSesion(contexto.app, 'vendedora')).expect(403);
    });

    it('otro módulo puede impedir la edición, que no modifica nada', async () => {
      quitar.push(
        registrarManejadorDeVenta({
          evento: 'EDITADA',
          modulo: 'prueba',
          manejar: async () => {
            throw new ApiError({ status: 409, code: 'PEDIDO_DESPACHADO', mensaje: 'El pedido ya se despachó.' });
          },
        }),
      );
      const venta = await registrar();
      expect((await editar(venta.id, una(1)).expect(409)).body.code).toBe('PEDIDO_DESPACHADO');
      expect((await e.obtener(venta.id)).body.datos).toMatchObject({ unidades: 2, ediciones: [] });
      expect(await e.disponible(e.variantes[0]!)).toBe(8);
    });
  });

  describe('Pedido de la venta editada', () => {
    const pedidoDe = (ventaId: number) =>
      contexto.orm.em.fork().findOneOrFail(Pedido, { venta: ventaId }, { populate: ['bultos'], refresh: true });
    const conEnvio = () => registrar({ canal: 'REDES_SOCIALES', entrega: ENTREGA, totalEnvio: 1500 });
    const cambiarPedido = (ventaId: number, cambios: object) =>
      contexto.orm.em.fork().nativeUpdate(Pedido, { venta: ventaId }, cambios);
    const otraDireccion = { ...ENTREGA.direccion, calle: 'Córdoba', numero: '980', piso: null, departamento: null };

    it('cambiar la dirección en la edición cambia la del pedido y la provincia estima de nuevo la entrega', async () => {
      await contexto.enContexto(() => tarifasEnvioService.asegurarCatalogo());
      await contexto.orm.em.fork().nativeUpdate(TarifaEnvio, { provincia: 'CORDOBA' as never }, { diasEntrega: 9 });
      const { id } = await conEnvio();
      const antes = await pedidoDe(id);
      expect(antes.estado).toBe(EstadoPedido.PENDIENTE_PREPARACION);

      await editar(id, { entrega: { ...ENTREGA, direccion: otraDireccion }, totalEnvio: 1500 }).expect(200);
      const despues = await pedidoDe(id);
      expect(despues.direccionDestino).toMatchObject({ calle: 'Córdoba', numero: '980', piso: null });
      expect(despues.fechaEntregaEstimada).toBe(antes.fechaEntregaEstimada);

      const entrega = { ...ENTREGA, nombreDestinatario: 'Ana Ríos', direccion: { ...otraDireccion, provincia: 'CORDOBA' } };
      await editar(id, { entrega, totalEnvio: 1500, version: 1 }).expect(200);
      const otraProvincia = await pedidoDe(id);
      expect(otraProvincia).toMatchObject({ nombreDestinatario: 'Ana Ríos' });
      const venta = await contexto.orm.em.fork().findOneOrFail(Venta, id);
      expect(otraProvincia.fechaEntregaEstimada).toBe(sumarDias(diaEnArgentina(venta.fechaCreacion), 9));
    });

    it('con el pedido despachado o no entregado, la venta no se edita y el detalle informa el motivo', async () => {
      const { id } = await conEnvio();
      for (const estado of [EstadoPedido.DESPACHADO, EstadoPedido.NO_ENTREGADO]) {
        await cambiarPedido(id, { estado });
        const { body } = await editar(id, { ...una(1), entrega: ENTREGA, totalEnvio: 1500 }).expect(409);
        expect(body.code).toBe('VENTA_EDICION_PEDIDO_DESPACHADO');
        const sinEnvio = await editar(id, una(2)).expect(409);
        expect(sinEnvio.body.code).toBe('VENTA_EDICION_PEDIDO_DESPACHADO');
        expect((await e.obtener(id)).body.datos.edicion).toMatchObject({ editable: false, motivo: 'PEDIDO_DESPACHADO' });
      }
      expect((await pedidoDe(id)).estado).toBe(EstadoPedido.NO_ENTREGADO);
      expect((await e.obtener(id)).body.datos).toMatchObject({ unidades: 2, totalEnvio: 1500 });
    });

    it('agregar el envío crea el pedido; quitarlo lo cancela y volver a agregarlo lo reactiva', async () => {
      const { id } = await registrar({ canal: 'REDES_SOCIALES' });
      const conPedido = (await editar(id, { entrega: ENTREGA, totalEnvio: 1500 }).expect(200)).body.datos;
      expect(conPedido.estado).toBe('COMPLETADA');
      const creado = await pedidoDe(id);
      expect(creado.estado).toBe(EstadoPedido.PENDIENTE_PREPARACION);

      await editar(id, { version: 1 }).expect(200);
      expect((await pedidoDe(id)).estado).toBe(EstadoPedido.CANCELADO);

      await editar(id, { entrega: { ...ENTREGA, direccion: otraDireccion }, totalEnvio: 1500, version: 2 }).expect(200);
      const reactivado = await pedidoDe(id);
      expect(reactivado).toMatchObject({ id: creado.id, estado: EstadoPedido.PENDIENTE_PREPARACION });
      expect(reactivado.direccionDestino.calle).toBe('Córdoba');
      expect(await contexto.orm.em.fork().count(Pedido, { venta: id })).toBe(1);
    });

    it('pedido preparado: cambiar las líneas lo vuelve a preparación sin bultos; cambiar la entrega lo conserva', async () => {
      const { id } = await conEnvio();
      const pedido = await pedidoDe(id);
      const prepararlo = async () => {
        const em = contexto.orm.em.fork();
        em.create(Bulto, { pedido: em.getReference(Pedido, pedido.id), pesoKg: 1, largoCm: 20, anchoCm: 20, altoCm: 20, valorDeclarado: 5000 });
        await em.flush();
        await cambiarPedido(id, { estado: EstadoPedido.PREPARADO, fechaFinPreparacion: new Date() });
      };
      await prepararlo();

      const entrega = { ...ENTREGA, telefonoContacto: '341 555-0199' };
      await editar(id, { entrega, totalEnvio: 1500 }).expect(200);
      const soloEntrega = await pedidoDe(id);
      expect(soloEntrega).toMatchObject({ estado: EstadoPedido.PREPARADO, telefonoContacto: '341 555-0199' });
      expect(soloEntrega.bultos).toHaveLength(1);

      await editar(id, { ...una(1), entrega, totalEnvio: 1500, version: 1 }).expect(200);
      const otrasLineas = await pedidoDe(id);
      expect(otrasLineas).toMatchObject({ estado: EstadoPedido.PENDIENTE_PREPARACION, fechaFinPreparacion: null });
      expect(otrasLineas.bultos).toHaveLength(0);
    });

    it('con una devolución en curso, la venta no se edita hasta que se resuelva', async () => {
      await contexto.enContexto(() => politicaDevolucionService.asegurarRegistro());
      await contexto.orm.em.fork().nativeUpdate(PoliticaDevolucion, { id: { $gt: 0 } }, { diasHastaSinMotivo: 10 });
      const venta = (await e.registrar().expect(201)).body.datos;
      await con(request(contexto.app).post('/api/devoluciones'))
        .send({ ventaId: venta.id, lineas: [{ lineaVentaId: venta.lineas[0].id, cantidad: 2, motivo: 'DEFECTO_FABRICACION' }] })
        .expect(201);

      for (const cambios of [una(1), { lineas: [{ varianteId: e.variantes[1], cantidad: 1 }] }]) {
        const { body } = await editar(venta.id, cambios).expect(409);
        expect(body.code).toBe('VENTA_EDICION_DEVOLUCION_EN_CURSO');
      }
      expect((await e.obtener(venta.id)).body.datos.edicion.motivo).toBe('DEVOLUCION_EN_CURSO');
      expect((await e.obtener(venta.id)).body.datos.unidades).toBe(2);
    });
  });

  describe('Comprador y facturación', () => {
    it('propone facturar la venta que informa un CUIT y exige identificar al comprador por el importe', async () => {
      const venta = await registrar();
      await cambiarFiscales(contexto, { montoMaximoTicket: 1_000_000, montoIdentificacionConsumidorFinal: 1_000_000 });
      const falta = await editar(venta.id, una(3)).expect(409);
      expect(falta.body.code).toBe('VENTA_RECEPTOR_SIN_IDENTIFICAR');
      const { body } = await editar(venta.id, {
        ...una(3),
        receptor: { cuit: '20-12345678-6', razonSocial: 'Marta Quiroga', condicionIva: 'CONSUMIDOR_FINAL' },
      }).expect(200);
      expect(body.datos).toMatchObject({ estadoFacturacion: 'PENDIENTE_FACTURACION', cliente: 'Marta Quiroga' });
    });
  });

  describe('Venta mayorista', () => {
    const DIRECCION = { ...ENTREGA.direccion, codigoPostal: 'S2000ABC' };
    const hoy = diaEnArgentina();
    let clienteId: number;

    beforeEach(async () => {
      const { body } = await con(request(contexto.app).post('/api/clientes-mayoristas'))
        .send({
          razonSocial: 'Regalería del Litoral S.R.L.',
          cuit: '20-12345678-6',
          condicionIva: 'RESPONSABLE_INSCRIPTO',
          emailFacturacion: 'facturas@litoral.test',
          limiteCredito: 20000,
          plazoPagoDefault: 30,
          telefono: '0341 455-1234',
          direccionFiscal: DIRECCION,
          direccionEntrega: DIRECCION,
          usuarioId: null,
        })
        .expect(201);
      clienteId = body.datos.id;
    });

    /** Cuatro unidades a $4.000: $6.000 cobrados y $10.000 a 45 días. */
    const vender = async () =>
      (
        await con(request(contexto.app).post('/api/ventas/mayoristas'))
          .send({
            clienteMayoristaId: clienteId,
            medioPago: 'EFECTIVO',
            lineas: [{ varianteId: e.variantes[0], cantidad: 4, precioUnitario: 4000 }],
            cuotas: [
              { importe: 6000, fechaVencimiento: hoy, pagada: true },
              { importe: 10000, fechaVencimiento: sumarDias(hoy, 45) },
            ],
          })
          .expect(201)
      ).body.datos;

    it('pacta de nuevo las cuotas impagas y conserva las pagadas', async () => {
      const venta = await vender();
      const mal = await editar(venta.id, una(3)).expect(409);
      expect(mal.body).toMatchObject({ code: 'VENTA_CUOTAS_NO_COINCIDEN' });
      const { body } = await editar(venta.id, {
        ...una(3),
        cuotas: [
          { importe: 2000, fechaVencimiento: sumarDias(hoy, 30) },
          { importe: 4000, fechaVencimiento: sumarDias(hoy, 60) },
        ],
      }).expect(200);
      expect(body.datos).toMatchObject({ totalNeto: 12000, diferenciaDeCobro: 0, cliente: 'Regalería del Litoral S.R.L.' });
      expect(body.datos.receptor.cuit).toBe('20123456786');
      expect(body.datos.cuotas.map((c: { numeroCuota: number; importe: number; saldo: number }) => [c.numeroCuota, c.importe, c.saldo])).toEqual([
        [1, 6000, 0],
        [2, 2000, 2000],
        [3, 4000, 4000],
      ]);
    });

    it('con un total menor que lo cobrado, no quedan cuotas impagas e informa lo que resta devolver', async () => {
      const venta = await vender();
      const { body } = await editar(venta.id, una(1)).expect(200);
      expect(body.datos).toMatchObject({ totalNeto: 4000, cobrado: 6000, diferenciaDeCobro: -2000 });
      expect(body.datos.cuotas).toHaveLength(1);
      // Una segunda edición vuelve a considerar lo que se cobró
      const otra = await editar(venta.id, {
        ...una(2),
        version: 1,
        cuotas: [{ importe: 2000, fechaVencimiento: sumarDias(hoy, 30) }],
      }).expect(200);
      expect(otra.body.datos).toMatchObject({ totalNeto: 8000, cobrado: 6000, diferenciaDeCobro: 0 });
    });

    it('RNS-CLI-03: controla el crédito que la edición agrega', async () => {
      const venta = await vender();
      const cambios = {
        ...una(8),
        cuotas: [{ importe: 26000, fechaVencimiento: sumarDias(hoy, 45) }],
      };
      const { body } = await editar(venta.id, cambios).expect(409);
      expect(body.code).toBe('VENTA_LIMITE_DE_CREDITO_SUPERADO');
      await editar(venta.id, { ...cambios, autorizaExcesoCredito: true }).expect(200);
      const cuenta = await con(request(contexto.app).get(`/api/ventas/mayoristas/${clienteId}/cuenta-corriente`)).expect(200);
      expect(cuenta.body.datos.deuda).toBe(26000);
    });

    it('exige además administrar a los clientes mayoristas', async () => {
      const venta = await vender();
      await crearUsuario(contexto.orm, { nombreUsuario: 'editora', permisos: ['ventas:editar'] });
      await editar(venta.id, una(3), await iniciarSesion(contexto.app, 'editora')).expect(403);
    });
  });

  it('el permiso de edición alcanza para consultar lo que la pantalla necesita, sin registrar ventas', async () => {
    const venta = await registrar();
    await crearUsuario(contexto.orm, { nombreUsuario: 'editora', permisos: ['ventas:editar'] });
    const cookie = await iniciarSesion(contexto.app, 'editora');
    const consultar = (ruta: string) => request(contexto.app).get(`/api/${ruta}`).set('Cookie', cookie);

    const stock = await consultar(`stock?varianteIds=${e.variantes[0]},${e.variantes[0]}`).expect(200);
    expect(stock.body.datos.map((f: { varianteId: number }) => f.varianteId)).toEqual([e.variantes[0]]);
    await consultar('stock?varianteIds=1;2').expect(400);
    for (const ruta of [
      `ventas/${venta.id}`,
      `ventas/descuento-vigente?varianteId=${e.variantes[0]}&cantidad=1`,
      `tiendanube/compras/venta/${venta.id}`,
      'medios-de-pago',
      'canales-de-venta',
      'datos-fiscales',
    ]) {
      await consultar(ruta).expect(200);
    }
    await request(contexto.app).post(`/api/ventas/${venta.id}/cancelar`).set('Cookie', cookie).expect(403);
  });

  it('la venta de un canal que pasó a requerir envío se edita sin cambiar su estado', async () => {
    const venta = await registrar();
    await cambiarCanal(contexto, NombreCanalVenta.MOSTRADOR, { requiereEnvio: true });
    expect((await editar(venta.id, una(1)).expect(200)).body.datos.estado).toBe('ENTREGADA');
  });
});
