import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { CanalVenta, NombreCanalVenta } from '../src/modules/canales-venta/canal-venta.entity';
import { canalesVentaService } from '../src/modules/canales-venta/canales-venta.service';
import { Categoria } from '../src/modules/categorias/categoria.entity';
import { DatosFiscales } from '../src/modules/datos-fiscales/datos-fiscales.entity';
import { datosFiscalesService } from '../src/modules/datos-fiscales/datos-fiscales.service';
import { mediosPagoService } from '../src/modules/medios-pago/medios-pago.service';
import { ERRORES as ERRORES_PAGOS } from '../src/modules/pagos/pagos.errors';
import { pagosService } from '../src/modules/pagos/pagos.service';
import { EstadoCobro } from '../src/modules/pagos/procesador-pagos';
import { ProductoPrecio } from '../src/modules/productos/producto-precio.entity';
import { ProductoVariante } from '../src/modules/productos/producto-variante.entity';
import { Producto } from '../src/modules/productos/producto.entity';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { MovimientoStock, TipoMovimientoStock } from '../src/modules/stock/movimiento-stock.entity';
import { StockDisponible } from '../src/modules/stock/stock-disponible.entity';
import { Cuota } from '../src/modules/ventas/cuota.entity';
import { LineaVenta } from '../src/modules/ventas/linea-venta.entity';
import { Venta } from '../src/modules/ventas/venta.entity';
import { calcularVenta } from '../src/modules/ventas/ventas.calculo';
import { proponerFacturacion } from '../src/modules/ventas/ventas.service';
import { registrarProveedorDeDescuentos, type ConsultaDescuento } from '../src/shared/db/descuentos';
import { registrarManejadorDeVenta } from '../src/shared/db/eventos-venta';
import { diaEnArgentina, sumarDias } from '../src/shared/fecha';
import { ApiError } from '../src/shared/http/api-error';
import { usarContextoDePrueba } from './apoyo/contexto';
import { crearUsuario, iniciarSesion } from './apoyo/datos';
import { ENTREGA } from './apoyo/ventas';

const RUTA = '/api/ventas';

describe('Cálculo de una venta', () => {
  const linea = { cantidad: 2, precioUnitario: 450_000, descuentoAplicado: 10, alicuotaIva: 21 };

  it('RNS-VENTA-11: el subtotal de la línea es precio por cantidad menos su descuento', () => {
    const venta = calcularVenta([linea], { totalEnvio: 0, alicuotaEnvio: 21, preciosIncluyenIva: true });
    expect(venta.lineas[0]).toMatchObject({ bruto: 900_000, descuento: 90_000, subtotal: 810_000 });
  });

  it('RNS-VENTA-14: con precios que incluyen el IVA, el total no lo suma y lo informa', () => {
    const venta = calcularVenta([linea], { totalEnvio: 0, alicuotaEnvio: 21, preciosIncluyenIva: true });
    // 810.000 × 21 / 121 = 140.578,51
    expect(venta).toMatchObject({
      totalBruto: 900_000,
      totalDescuentos: 90_000,
      totalImpuestos: 140_579,
      totalEnvio: 0,
      totalNeto: 810_000,
    });
  });

  it('RNS-VENTA-14: con precios netos, el IVA se suma al total', () => {
    const venta = calcularVenta([linea], { totalEnvio: 0, alicuotaEnvio: 21, preciosIncluyenIva: false });
    expect(venta).toMatchObject({ totalImpuestos: 170_100, totalNeto: 980_100 });
  });

  it('RNS-VENTA-13: el descuento no alcanza al envío, que lleva la alícuota general', () => {
    const venta = calcularVenta([linea], { totalEnvio: 100_000, alicuotaEnvio: 21, preciosIncluyenIva: false });
    expect(venta).toMatchObject({ totalDescuentos: 90_000, totalImpuestos: 191_100, totalNeto: 1_101_100 });
  });

  it('redondea al centavo el descuento y el IVA de cada línea, con el medio centavo hacia arriba', () => {
    const venta = calcularVenta([{ cantidad: 1, precioUnitario: 1_999, descuentoAplicado: 10.5, alicuotaIva: 21 }], {
      totalEnvio: 0,
      alicuotaEnvio: 21,
      preciosIncluyenIva: false,
    });
    // 1.999 × 10,5 % = 209,895 → 210; 1.789 × 21 % = 375,69 → 376
    expect(venta.lineas[0]).toEqual({ bruto: 1_999, descuento: 210, subtotal: 1_789, iva: 376 });
  });

  it('propone facturar la venta que supera el importe máximo del ticket o lleva el CUIT del receptor', () => {
    expect(proponerFacturacion(500_000, null, { montoMaximoTicket: undefined })).toBe('SIN_FACTURAR');
    expect(proponerFacturacion(500_000, null, { montoMaximoTicket: 500_000 })).toBe('SIN_FACTURAR');
    expect(proponerFacturacion(500_001, null, { montoMaximoTicket: 500_000 })).toBe('PENDIENTE_FACTURACION');
    expect(proponerFacturacion(100, '30712345671', { montoMaximoTicket: undefined })).toBe('PENDIENTE_FACTURACION');
  });
});

describe('Ventas', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];
  let vendedorId: number;
  let productoId: number;
  /** Dos variantes activas del mismo producto ($4.500): la primera con 10 unidades y la segunda con 3. */
  let variantes: number[];
  const quitar: (() => void)[] = [];

  const con = <T extends { set(campo: string, valor: string[]): T }>(solicitud: T) => solicitud.set('Cookie', cookie);

  /** Modifica los datos fiscales del negocio. Los importes, en centavos. */
  async function fiscales(cambios: Partial<DatosFiscales>) {
    const fork = contexto.orm.em.fork();
    Object.assign(await fork.findOneOrFail(DatosFiscales, { id: { $gt: 0 } }), cambios);
    await fork.flush();
  }
  async function canal(nombre: NombreCanalVenta, cambios: Partial<CanalVenta>) {
    const fork = contexto.orm.em.fork();
    Object.assign(await fork.findOneOrFail(CanalVenta, { nombre }), cambios);
    await fork.flush();
  }
  const ajustar = (varianteId: number, cantidad: number) =>
    con(request(contexto.app).post(`/api/stock/${varianteId}/ajustar`))
      .send({ modo: 'DIFERENCIA', tipo: 'AJUSTE_INVENTARIO', cantidad, motivo: 'Conteo del depósito.' })
      .expect(200);
  const disponible = async (varianteId: number) =>
    (await contexto.orm.em.fork().findOneOrFail(StockDisponible, { variante: varianteId })).cantidadDisponible;

  /** Venta de mostrador en efectivo: dos copas ámbar. */
  const cuerpo = (cambios: Record<string, unknown> = {}) => ({
    canal: 'MOSTRADOR',
    medioPago: 'EFECTIVO',
    lineas: [{ varianteId: variantes[0], cantidad: 2 }],
    ...cambios,
  });
  const registrar = (cambios: Record<string, unknown> = {}) =>
    con(request(contexto.app).post(RUTA)).send(cuerpo(cambios));
  const obtener = (id: number) => con(request(contexto.app).get(`${RUTA}/${id}`));
  const confirmar = (id: number) => con(request(contexto.app).post(`${RUTA}/${id}/confirmar-cobro`));
  const cambiarMedio = (id: number, medioPago: string) =>
    con(request(contexto.app).post(`${RUTA}/${id}/cambiar-medio-de-pago`)).send({ medioPago });

  beforeEach(async () => {
    await contexto.enContexto(async () => {
      await canalesVentaService.asegurarCatalogo();
      await mediosPagoService.asegurarCatalogo();
      await datosFiscalesService.asegurarRegistro();
    });
    await fiscales({ cuit: '30712345671', razonSocial: 'Bazar Champagne Florentina S.R.L.' });

    const usuario = await crearUsuario(contexto.orm, {
      permisos: ['ventas:registrar', 'ventas:leer', 'stock:ajustar', 'productos:editar', 'precios:editar'],
    });
    vendedorId = usuario.id;
    cookie = await iniciarSesion(contexto.app);

    const fork = contexto.orm.em.fork();
    const categoria = fork.create(Categoria, { nombre: 'Cristalería', descripcion: 'Copas y vasos.', padre: null });
    const proveedor = fork.create(Proveedor, {
      razonSocial: 'Cristalería Rigolleau S.A.',
      cuit: '30712345671',
      email: 'ventas@rigolleau.test',
      telefono: '011 4000-1234',
      plazoEntregaDias: 5,
      metodosPago: 'TRANSFERENCIA',
      condicionTributaria: 'IVA',
      montoMinimoCompra: 0,
    } as never);
    await fork.flush();

    const { body } = await con(request(contexto.app).post('/api/productos'))
      .send({
        nombre: 'Copa de vino Rigolleau',
        descripcion: 'Copa de vidrio para vino.',
        stockMinimo: 0,
        codigoInterno: 'CRI-077',
        pesoUnitario: null,
        tamanioPorCapacidad: true,
        categoriaId: categoria.id,
        proveedorIds: [proveedor.id],
        precio: 4500,
        costo: 2100,
        tipo: 'BIEN',
        usaToleranciaBase: true,
        toleranciaPrecioPorcentaje: null,
        toleranciaCantidadPorcentaje: null,
        variantes: [
          { color: 'Ámbar', material: null, tamanio: '350 ml', altoCm: null, anchoCm: null, largoCm: null },
          { color: 'Transparente', material: null, tamanio: '350 ml', altoCm: null, anchoCm: null, largoCm: null },
        ],
      })
      .expect(201);
    productoId = body.datos.id;
    variantes = body.datos.variantes.map((v: { id: number }) => v.id);
    // La activación exige una foto (RNS-STK-03): acá se activa directo, porque no es lo que se prueba
    await fork.nativeUpdate(Producto, { id: productoId }, { activo: true });
    await fork.nativeUpdate(ProductoVariante, { producto: productoId }, { activo: true });
    await ajustar(variantes[0]!, 10);
    await ajustar(variantes[1]!, 3);
  });

  afterEach(() => {
    while (quitar.length) quitar.pop()!();
  });

  describe('POST /api/ventas', () => {
    it('RNS-VENTA-07 y RNS-VENTA-11: registra la venta con sus importes congelados', async () => {
      const { body } = await registrar({
        lineas: [
          { varianteId: variantes[0], cantidad: 2, descuentoAplicado: 10 },
          { varianteId: variantes[1], cantidad: 1 },
        ],
      }).expect(201);

      expect(body.datos).toMatchObject({
        numero: `V-${String(body.datos.id).padStart(5, '0')}`,
        canal: 'MOSTRADOR',
        medioPago: 'EFECTIVO',
        totalBruto: 13500,
        totalDescuentos: 900,
        totalEnvio: 0,
        totalNeto: 12600,
        // 8.100 × 21 / 121 + 4.500 × 21 / 121 = 1.405,79 + 780,99
        totalImpuestos: 2186.78,
        preciosIncluyenIva: true,
        unidades: 3,
        cobroEnProceso: false,
      });
      const lineas = [...body.datos.lineas].sort((a, b) => a.varianteId - b.varianteId);
      expect(lineas).toEqual([
        expect.objectContaining({
          varianteId: variantes[0],
          producto: 'Copa de vino Rigolleau',
          color: 'Ámbar',
          cantidad: 2,
          precioUnitarioVendido: 4500,
          descuentoAplicado: 10,
          subtotal: 8100,
          alicuotaIva: 21,
          estado: 'VIGENTE',
        }),
        expect.objectContaining({ varianteId: variantes[1], cantidad: 1, subtotal: 4500, descuentoAplicado: 0 }),
      ]);
    });

    it('RNS-VENTA-10: un cambio de precio posterior no modifica la venta registrada', async () => {
      const { body } = await registrar().expect(201);
      const fork = contexto.orm.em.fork();
      // El precio vigente pasa a ser $5.200
      for (const precio of await fork.find(ProductoPrecio, { producto: productoId })) precio.valor = 520_000;
      await fork.flush();

      const { body: consulta } = await obtener(body.datos.id).expect(200);
      expect(consulta.datos).toMatchObject({ totalNeto: 9000 });
      expect(consulta.datos.lineas[0]).toMatchObject({ precioUnitarioVendido: 4500, subtotal: 9000 });
      const { body: nueva } = await registrar().expect(201);
      expect(nueva.datos.lineas[0]).toMatchObject({ precioUnitarioVendido: 5200 });
    });

    it('RNS-VENTA-10 y RNS-ROL-01: admite un precio puntual por línea', async () => {
      const { body } = await registrar({
        lineas: [{ varianteId: variantes[0], cantidad: 2, precioUnitario: 4000 }],
      }).expect(201);
      expect(body.datos).toMatchObject({ totalBruto: 8000, totalNeto: 8000 });
      expect(body.datos.lineas[0]).toMatchObject({ precioUnitarioVendido: 4000 });
    });

    it('RNS-VENTA-14: con precios netos, suma el IVA al total', async () => {
      await fiscales({ preciosIncluyenIva: false });
      const { body } = await registrar().expect(201);
      expect(body.datos).toMatchObject({
        totalBruto: 9000,
        totalImpuestos: 1890,
        totalNeto: 10890,
        preciosIncluyenIva: false,
      });
    });

    it('RNS-VENTA-05: sin pedido, la venta cobrada queda entregada en el mismo acto', async () => {
      const { body } = await registrar().expect(201);
      expect(body.datos).toMatchObject({ estado: 'ENTREGADA' });
    });

    it('RNS-VENTA-05 y CUU12.1: la venta con envío lleva pedido y, cobrada, queda completada con sus datos de entrega', async () => {
      await canal(NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const { body } = await registrar({ canal: 'REDES_SOCIALES', totalEnvio: 1500, entrega: ENTREGA }).expect(201);
      expect(body.datos).toMatchObject({
        estado: 'COMPLETADA',
        canal: 'REDES_SOCIALES',
        totalEnvio: 1500,
        totalNeto: 10500,
        entrega: ENTREGA,
      });
    });

    it('CUU12.1: la venta por redes sociales sin envío se retira en el local y queda entregada', async () => {
      await canal(NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const { body } = await registrar({ canal: 'REDES_SOCIALES' }).expect(201);
      expect(body.datos).toMatchObject({ estado: 'ENTREGADA', canal: 'REDES_SOCIALES', totalEnvio: 0, entrega: null });
    });

    it('RNS-VENTA-12: admite el envío gratuito y guarda el teléfono vacío como nulo', async () => {
      await canal(NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const entrega = { ...ENTREGA, telefonoContacto: '' };
      const { body } = await registrar({ canal: 'REDES_SOCIALES', entrega }).expect(201);
      expect(body.datos).toMatchObject({ estado: 'COMPLETADA', totalEnvio: 0, totalNeto: 9000 });
      expect(body.datos.entrega).toMatchObject({ nombreDestinatario: 'Lucía Fernández', telefonoContacto: null });
    });

    it('RNS-VENTA-12: rechaza un importe de envío sin los datos de entrega', async () => {
      await canal(NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const { body } = await registrar({ canal: 'REDES_SOCIALES', totalEnvio: 1500 }).expect(409);
      expect(body).toMatchObject({ code: 'VENTA_ENVIO_SIN_ENTREGA', campos: { entrega: 'VENTA_ENVIO_SIN_ENTREGA' } });
    });

    it('RNS-CAN-01: rechaza los datos de entrega en un canal que no admite envíos', async () => {
      const { body } = await registrar({ entrega: ENTREGA }).expect(409);
      expect(body).toMatchObject({
        code: 'VENTA_ENVIO_NO_CORRESPONDE',
        campos: { entrega: 'VENTA_ENVIO_NO_CORRESPONDE' },
      });
    });

    it('CUU12.1: exige el destinatario y una dirección de entrega completa', async () => {
      await canal(NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const entrega = { nombreDestinatario: ' ', direccion: { ...ENTREGA.direccion, codigoPostal: '20' } };
      const { body } = await registrar({ canal: 'REDES_SOCIALES', entrega }).expect(400);
      expect(body.campos).toMatchObject({
        'entrega.nombreDestinatario': 'DEMASIADO_CORTO',
        'entrega.direccion.codigoPostal': 'FORMATO_INVALIDO',
      });
    });

    it('RNS-VENTA-12: rechaza un importe de envío en un canal que no lo requiere', async () => {
      const { body } = await registrar({ totalEnvio: 1500 }).expect(409);
      expect(body).toMatchObject({
        code: 'VENTA_ENVIO_NO_CORRESPONDE',
        campos: { totalEnvio: 'VENTA_ENVIO_NO_CORRESPONDE' },
      });
    });

    it('RNS-VENTA-02/03 y RNS-CAN-02: exige un canal de registro manual y un medio de pago del catálogo', async () => {
      const { body } = await registrar({ canal: 'MERCADO_LIBRE', medioPago: 'CHEQUE' }).expect(400);
      expect(body.campos).toEqual({ canal: 'VALOR_NO_PERMITIDO', medioPago: 'VALOR_NO_PERMITIDO' });
      const sinDatos = await con(request(contexto.app).post(RUTA)).send({ lineas: [] }).expect(400);
      expect(sinDatos.body.campos).toMatchObject({ canal: 'REQUERIDO', medioPago: 'REQUERIDO' });
    });

    it('RNS-VENTA-06: el vendedor es el usuario de la sesión y la venta no lleva cliente', async () => {
      const { body } = await registrar().expect(201);
      expect(body.datos).toMatchObject({ vendedor: 'prueba', cliente: null, clienteMayoristaId: null });
      const venta = await contexto.orm.em.fork().findOneOrFail(Venta, body.datos.id);
      expect(venta.vendedor?.id).toBe(vendedorId);
    });

    it('RNS-AUD-05: la venta, sus líneas y sus movimientos de stock no generan registros de auditoría', async () => {
      const antes = await contexto.orm.em.fork().count(ObjetoAuditoria, {});
      await registrar().expect(201);
      expect(await contexto.orm.em.fork().count(ObjetoAuditoria, {})).toBe(antes);
    });

    it('RNS-VMO-01: registra un movimiento de venta por línea y descuenta el stock', async () => {
      const { body } = await registrar({
        lineas: [
          { varianteId: variantes[0], cantidad: 2 },
          { varianteId: variantes[1], cantidad: 3 },
        ],
      }).expect(201);

      expect(await disponible(variantes[0]!)).toBe(8);
      expect(await disponible(variantes[1]!)).toBe(0);
      const movimientos = await contexto.orm.em
        .fork()
        .find(MovimientoStock, { tipo: TipoMovimientoStock.VENTA_MOSTRADOR }, { orderBy: { cantidad: 'desc' } });
      const lineaDe = (varianteId: number) =>
        body.datos.lineas.find((l: { varianteId: number }) => l.varianteId === varianteId).id;
      expect(movimientos.map((m) => [m.variante.id, m.cantidad, m.lineaVenta?.id])).toEqual([
        [variantes[0], -2, lineaDe(variantes[0]!)],
        [variantes[1], -3, lineaDe(variantes[1]!)],
      ]);
    });

    it('RNS-VMO-01: la venta por redes sociales registra su propio tipo de movimiento', async () => {
      await registrar({ canal: 'REDES_SOCIALES' }).expect(201);
      const movimientos = await contexto.orm.em
        .fork()
        .find(MovimientoStock, { tipo: TipoMovimientoStock.VENTA_REDES_SOCIALES });
      expect(movimientos).toHaveLength(1);
    });

    it('RNS-VMO-03: no registra la venta si el stock de una línea es insuficiente', async () => {
      const { body } = await registrar({
        lineas: [
          { varianteId: variantes[0], cantidad: 2 },
          { varianteId: variantes[1], cantidad: 4 },
        ],
      }).expect(409);

      expect(body).toMatchObject({
        code: 'VENTA_STOCK_INSUFICIENTE',
        campos: { 'lineas.1.cantidad': 'VENTA_STOCK_INSUFICIENTE' },
      });
      const fork = contexto.orm.em.fork();
      expect(await fork.count(Venta)).toBe(0);
      expect(await fork.count(LineaVenta)).toBe(0);
      expect(await disponible(variantes[0]!)).toBe(10);
    });

    it('RNS-CUO-01, RNS-CUO-02 y RNS-CUO-06: la venta de contado tiene una cuota por el total, pagada', async () => {
      const { body } = await registrar().expect(201);
      expect(body.datos.cuotas).toEqual([
        expect.objectContaining({
          numeroCuota: 1,
          importe: 9000,
          fechaVencimiento: diaEnArgentina(),
          vencida: false,
        }),
      ]);
      expect(body.datos.cuotas[0].fechaPago).toEqual(expect.any(String));
      expect(await contexto.orm.em.fork().count(Cuota, { venta: body.datos.id })).toBe(1);
    });

    it('rechaza una variante repetida, una variante inactiva y un producto sin precio vigente', async () => {
      const repetida = await registrar({
        lineas: [
          { varianteId: variantes[0], cantidad: 1 },
          { varianteId: variantes[0], cantidad: 1 },
        ],
      }).expect(400);
      expect(repetida.body.campos).toEqual({ 'lineas.1.varianteId': 'VALOR_NO_PERMITIDO' });

      await contexto.orm.em.fork().nativeUpdate(ProductoVariante, { id: variantes[1] }, { activo: false });
      const inactiva = await registrar({ lineas: [{ varianteId: variantes[1], cantidad: 1 }] }).expect(409);
      expect(inactiva.body).toMatchObject({
        code: 'VENTA_VARIANTE_INACTIVA',
        campos: { 'lineas.0.varianteId': 'VENTA_VARIANTE_INACTIVA' },
      });
      const inexistente = await registrar({ lineas: [{ varianteId: 999_999, cantidad: 1 }] }).expect(409);
      expect(inexistente.body.code).toBe('VENTA_VARIANTE_INACTIVA');

      await contexto.orm.em.fork().nativeDelete(ProductoPrecio, {});
      const sinPrecio = await registrar().expect(409);
      expect(sinPrecio.body.code).toBe('VENTA_PRODUCTO_SIN_PRECIO');
    });

    it('rechaza una venta con total en cero', async () => {
      const { body } = await registrar({
        lineas: [{ varianteId: variantes[0], cantidad: 1, descuentoAplicado: 100 }],
      }).expect(409);
      expect(body.code).toBe('VENTA_TOTAL_INVALIDO');
    });

    it('no registra ventas sin el CUIT y la razón social del negocio', async () => {
      await fiscales({ cuit: null, razonSocial: null } as never);
      const { body } = await registrar().expect(409);
      expect(body.code).toBe('DATOS_FISCALES_INCOMPLETOS');
    });

    it('propone el estado de facturación según el importe máximo del ticket y el CUIT del receptor', async () => {
      const comun = await registrar().expect(201);
      expect(comun.body.datos.estadoFacturacion).toBe('SIN_FACTURAR');

      const conCuit = await registrar({
        receptor: { cuit: '20-12345678-6', razonSocial: 'Juan Pérez', condicionIva: 'RESPONSABLE_INSCRIPTO', domicilio: 'San Martín 1240, Rafaela' },
      }).expect(201);
      expect(conCuit.body.datos).toMatchObject({
        estadoFacturacion: 'PENDIENTE_FACTURACION',
        cliente: 'Juan Pérez',
        receptor: { cuit: '20123456786', razonSocial: 'Juan Pérez', condicionIva: 'RESPONSABLE_INSCRIPTO', domicilio: 'San Martín 1240, Rafaela' },
      });

      await fiscales({ montoMaximoTicket: 800_000 });
      const sobreElMaximo = await registrar().expect(201);
      expect(sobreElMaximo.body.datos.estadoFacturacion).toBe('PENDIENTE_FACTURACION');
      const elegido = await registrar({ estadoFacturacion: 'SIN_FACTURAR' }).expect(201);
      expect(elegido.body.datos.estadoFacturacion).toBe('SIN_FACTURAR');
    });

    it('Ley 24.240, art. 34: la venta a distancia informa su plazo de arrepentimiento; la del mostrador, no', async () => {
      const local = await registrar().expect(201);
      expect(local.body.datos.arrepentimiento).toBeNull();

      const retiro = await registrar({ canal: 'REDES_SOCIALES' }).expect(201);
      expect(retiro.body.datos.arrepentimiento).toEqual({
        dias: 10,
        hasta: sumarDias(diaEnArgentina(), 10),
        vigente: true,
      });

      // Con envío, el plazo corre desde la entrega
      await canal(NombreCanalVenta.REDES_SOCIALES, { requiereEnvio: true });
      const envio = await registrar({ canal: 'REDES_SOCIALES', entrega: ENTREGA }).expect(201);
      expect(envio.body.datos.arrepentimiento).toEqual({ dias: 10, hasta: null, vigente: true });
    });

    it('exige identificar al comprador de una venta a facturar desde el importe que fija ARCA', async () => {
      await fiscales({ montoIdentificacionConsumidorFinal: 900_000 });
      const sinIdentificar = await registrar({ estadoFacturacion: 'PENDIENTE_FACTURACION' }).expect(409);
      expect(sinIdentificar.body).toMatchObject({
        code: 'VENTA_RECEPTOR_SIN_IDENTIFICAR',
        campos: { 'receptor.numeroDocumento': 'VENTA_RECEPTOR_SIN_IDENTIFICAR' },
      });

      const { body } = await registrar({
        estadoFacturacion: 'PENDIENTE_FACTURACION',
        receptor: { tipoDocumento: 'DNI', numeroDocumento: '30123456', razonSocial: 'Ana Gómez' },
      }).expect(201);
      expect(body.datos.receptor).toMatchObject({ tipoDocumento: 'DNI', numeroDocumento: '30123456', cuit: null });
      // Sin factura no hace falta identificarlo
      await registrar({ estadoFacturacion: 'SIN_FACTURAR' }).expect(201);
    });

    it('valida los datos del receptor', async () => {
      const sinNumero = await registrar({ receptor: { tipoDocumento: 'DNI' } }).expect(400);
      expect(sinNumero.body.campos).toEqual({ 'receptor.numeroDocumento': 'REQUERIDO' });

      const dobleIdentificacion = await registrar({
        receptor: {
          cuit: '20123456786',
          condicionIva: 'CONSUMIDOR_FINAL',
          tipoDocumento: 'DNI',
          numeroDocumento: '30123456',
        },
      }).expect(400);
      expect(dobleIdentificacion.body.campos).toEqual({ 'receptor.numeroDocumento': 'VALOR_NO_PERMITIDO' });

      // RNS-CMP-05
      const facturaA = await registrar({ receptor: { condicionIva: 'RESPONSABLE_INSCRIPTO' } }).expect(400);
      expect(facturaA.body.campos).toEqual({
        'receptor.cuit': 'REQUERIDO',
        'receptor.razonSocial': 'REQUERIDO',
        'receptor.domicilio': 'REQUERIDO',
      });
    });

    it('requiere el permiso de registrar ventas', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'deposito', permisos: ['stock:leer', 'ventas:leer'] });
      const otra = await iniciarSesion(contexto.app, 'deposito');
      await request(contexto.app).post(RUTA).set('Cookie', otra).send(cuerpo()).expect(403);
      await request(contexto.app).post(RUTA).send(cuerpo()).expect(401);
    });
  });

  describe('Servicios', () => {
    /** Servicio activo del mismo proveedor y categoría que las copas: se da de alta para compras, no para la venta. */
    async function crearServicio(): Promise<number> {
      const fork = contexto.orm.em.fork();
      const producto = await fork.findOneOrFail(Producto, productoId, { populate: ['proveedores'] });
      const { body } = await con(request(contexto.app).post('/api/productos'))
        .send({
          tipo: 'SERVICIO',
          nombre: 'Flete a domicilio',
          descripcion: 'Traslado de mercadería.',
          codigoInterno: 'FLE-001',
          categoriaId: producto.categoria.id,
          proveedorIds: [producto.proveedores.getItems()[0]!.id],
          costo: 15000,
          usaToleranciaBase: true,
          toleranciaPrecioPorcentaje: null,
          toleranciaCantidadPorcentaje: null,
        })
        .expect(201);
      await fork.nativeUpdate(Producto, { id: body.datos.id }, { activo: true });
      await fork.nativeUpdate(ProductoVariante, { producto: body.datos.id }, { activo: true });
      return body.datos.variantes[0].id;
    }

    it('rechaza una línea de servicio con su propio error, en el campo de la línea, sin registrar la venta', async () => {
      const servicio = await crearServicio();
      const { body } = await registrar({
        lineas: [
          { varianteId: variantes[0], cantidad: 1 },
          { varianteId: servicio, cantidad: 1, precioUnitario: 20000 },
        ],
      }).expect(409);
      expect(body).toMatchObject({
        code: 'VENTA_VARIANTE_SERVICIO',
        campos: { 'lineas.1.varianteId': 'VENTA_VARIANTE_SERVICIO' },
      });
      expect(await contexto.orm.em.fork().count(Venta, {})).toBe(0);
      expect(await disponible(variantes[0]!)).toBe(10);
    });

    it('un servicio no tiene descuento vigente, porque no puede venderse', async () => {
      const servicio = await crearServicio();
      const { body } = await con(request(contexto.app).get(`${RUTA}/descuento-vigente`))
        .query({ varianteId: servicio, cantidad: 1, precioUnitario: 20000 })
        .expect(200);
      expect(body.datos.descuento).toBeNull();
    });
  });

  describe('Cobro con procesamiento', () => {
    it('RNS-CUO-05: la venta queda pendiente con el cobro en proceso y sin descontar stock', async () => {
      const { body } = await registrar({ medioPago: 'DEBITO' }).expect(201);
      expect(body.datos).toMatchObject({ estado: 'PENDIENTE', medioPago: 'DEBITO', cobroEnProceso: true });
      expect(body.datos.cuotas[0]).toMatchObject({ importe: 9000, fechaPago: null });
      expect(await disponible(variantes[0]!)).toBe(10);
      const cuota = await contexto.orm.em.fork().findOneOrFail(Cuota, { venta: body.datos.id });
      expect(cuota.referenciaPagoExterna).toMatch(/^SIM-900000-/);
    });

    it('RNS-VMO-03: no inicia el cobro si el stock no alcanza', async () => {
      const { body } = await registrar({
        medioPago: 'DEBITO',
        lineas: [{ varianteId: variantes[1], cantidad: 4 }],
      }).expect(409);
      expect(body.code).toBe('VENTA_STOCK_INSUFICIENTE');
      expect(await contexto.orm.em.fork().count(Venta)).toBe(0);
    });

    it('RNS-VENTA-05: con el cobro aprobado, la venta se completa y descuenta el stock', async () => {
      const { body: pendiente } = await registrar({ medioPago: 'CREDITO' }).expect(201);
      const { body } = await confirmar(pendiente.datos.id).expect(200);
      expect(body.datos).toMatchObject({ estado: 'ENTREGADA', cobroEnProceso: false });
      expect(body.datos.cuotas[0].fechaPago).toEqual(expect.any(String));
      expect(await disponible(variantes[0]!)).toBe(8);
      // RNS-CUO-05: la referencia del cobro queda en la cuota
      const cuota = await contexto.orm.em.fork().findOneOrFail(Cuota, { venta: pendiente.datos.id });
      expect(cuota.referenciaPagoExterna).toMatch(/^SIM-/);
    });

    it('con el cobro rechazado, la venta sigue pendiente y admite otro medio de pago (RNS-VENTA-03)', async () => {
      // El procesador simulado rechaza los importes terminados en ,99
      const { body: pendiente } = await registrar({
        medioPago: 'DEBITO',
        lineas: [{ varianteId: variantes[0], cantidad: 1, precioUnitario: 1999.99 }],
      }).expect(201);
      const id = pendiente.datos.id;

      const rechazo = await confirmar(id).expect(409);
      expect(rechazo.body.code).toBe('VENTA_COBRO_RECHAZADO');
      const { body: consulta } = await obtener(id).expect(200);
      expect(consulta.datos).toMatchObject({ estado: 'PENDIENTE', cobroEnProceso: false, medioPago: 'DEBITO' });
      expect(await disponible(variantes[0]!)).toBe(10);
      // Sin cobro en proceso no hay nada que confirmar
      expect((await confirmar(id).expect(409)).body.code).toBe('VENTA_SIN_COBRO_EN_PROCESO');

      const { body } = await cambiarMedio(id, 'EFECTIVO').expect(200);
      expect(body.datos).toMatchObject({ estado: 'ENTREGADA', medioPago: 'EFECTIVO', totalNeto: 1999.99 });
      expect(await disponible(variantes[0]!)).toBe(9);
    });

    it('el cambio a otro medio con procesamiento inicia un cobro nuevo', async () => {
      const { body: pendiente } = await registrar({
        medioPago: 'DEBITO',
        lineas: [{ varianteId: variantes[0], cantidad: 1, precioUnitario: 1999.99 }],
      }).expect(201);
      await confirmar(pendiente.datos.id).expect(409);
      const { body } = await cambiarMedio(pendiente.datos.id, 'CREDITO').expect(200);
      expect(body.datos).toMatchObject({ estado: 'PENDIENTE', medioPago: 'CREDITO', cobroEnProceso: true });
    });

    it('no cambia el medio de pago con un cobro en proceso ni en una venta ya cobrada', async () => {
      const { body: pendiente } = await registrar({ medioPago: 'DEBITO' }).expect(201);
      expect((await cambiarMedio(pendiente.datos.id, 'EFECTIVO').expect(409)).body.code).toBe(
        'VENTA_COBRO_EN_PROCESO',
      );

      const { body: cobrada } = await registrar().expect(201);
      expect((await cambiarMedio(cobrada.datos.id, 'DEBITO').expect(409)).body.code).toBe('VENTA_ESTADO_INVALIDO');
      expect((await confirmar(cobrada.datos.id).expect(409)).body.code).toBe('VENTA_ESTADO_INVALIDO');
      await confirmar(999_999).expect(404);
    });

    it('RNS-VMO-03: con el cobro aprobado y sin stock, la venta no se completa', async () => {
      const { body: pendiente } = await registrar({
        medioPago: 'DEBITO',
        lineas: [{ varianteId: variantes[1], cantidad: 3 }],
      }).expect(201);
      await ajustar(variantes[1]!, -2);
      const { body } = await confirmar(pendiente.datos.id).expect(409);
      expect(body.code).toBe('VENTA_STOCK_INSUFICIENTE');
      const { body: consulta } = await obtener(pendiente.datos.id).expect(200);
      expect(consulta.datos).toMatchObject({ estado: 'PENDIENTE', cobroEnProceso: true });
      expect(await disponible(variantes[1]!)).toBe(1);
    });
  });

  describe('Código QR y cancelación del cobro (D04)', () => {
    const cancelarCobro = (id: number, cookies = cookie) =>
      request(contexto.app).post(`${RUTA}/${id}/cancelar-cobro`).set('Cookie', cookies);
    const cuotaDe = (ventaId: number) => contexto.orm.em.fork().findOneOrFail(Cuota, { venta: ventaId });
    const pendiente = async () => (await registrar({ medioPago: 'DEBITO' }).expect(201)).body.datos;

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('la venta con el cobro en proceso devuelve el código QR como imagen y su vencimiento, también al consultarla', async () => {
      const venta = await pendiente();
      expect(venta.cobro).toEqual({
        qr: expect.stringMatching(/^data:image\/png;base64,/),
        vencimiento: expect.any(String),
      });
      const { body } = await obtener(venta.id).expect(200);
      expect(body.datos.cobro.qr).toBe(venta.cobro.qr);
      expect((await registrar().expect(201)).body.datos.cobro).toBeNull();
    });

    it('con el cobro aprobado, la cuota conserva la referencia y no el código', async () => {
      const venta = await pendiente();
      const { body } = await confirmar(venta.id).expect(200);
      expect(body.datos.cobro).toBeNull();
      const cuota = await cuotaDe(venta.id);
      expect(cuota).toMatchObject({ codigoQrCobro: null, vencimientoCobro: null });
      expect(cuota.referenciaPagoExterna).toMatch(/^SIM-/);
    });

    it('mientras el cobro no se resuelve, confirmar devuelve la venta sin cambios', async () => {
      const venta = await pendiente();
      vi.spyOn(pagosService, 'consultarEstado').mockImplementation(async (referencia) => ({
        referencia,
        estado: EstadoCobro.PENDIENTE,
        importe: 900_000,
      }));
      const { body } = await confirmar(venta.id).expect(200);
      expect(body.datos).toMatchObject({ estado: 'PENDIENTE', cobroEnProceso: true, cobro: venta.cobro });
    });

    it('cancela el cobro y la venta sigue pendiente, a la espera de otro medio de pago', async () => {
      const venta = await pendiente();
      const { body } = await cancelarCobro(venta.id).expect(200);
      expect(body.datos).toMatchObject({ estado: 'PENDIENTE', cobroEnProceso: false, cobro: null });
      expect(await cuotaDe(venta.id)).toMatchObject({ referenciaPagoExterna: null, codigoQrCobro: null });
      expect((await cancelarCobro(venta.id).expect(409)).body.code).toBe('VENTA_SIN_COBRO_EN_PROCESO');
      expect((await cambiarMedio(venta.id, 'EFECTIVO').expect(200)).body.datos.estado).toBe('ENTREGADA');
    });

    it('no cancela un cobro que el comprador ya pagó: se confirma', async () => {
      const venta = await pendiente();
      vi.spyOn(pagosService, 'cancelarCobro').mockResolvedValue(false);
      expect((await cancelarCobro(venta.id).expect(409)).body.code).toBe('VENTA_COBRO_APROBADO');
      expect((await confirmar(venta.id).expect(200)).body.datos.estado).toBe('ENTREGADA');
    });

    it('un cobro que venció antes de cancelarse deja la venta sin cobro', async () => {
      const venta = await pendiente();
      vi.spyOn(pagosService, 'cancelarCobro').mockResolvedValue(false);
      const informar = (estado: EstadoCobro) =>
        vi.spyOn(pagosService, 'consultarEstado').mockImplementation(async (referencia) => ({
          referencia,
          estado,
          importe: 900_000,
        }));
      informar(EstadoCobro.PENDIENTE);
      expect((await cancelarCobro(venta.id).expect(409)).body.code).toBe('VENTA_COBRO_EN_PROCESO');
      informar(EstadoCobro.RECHAZADO);
      expect((await cancelarCobro(venta.id).expect(200)).body.datos.cobroEnProceso).toBe(false);
    });

    it('si el procesador no está disponible, la venta no se registra y el cobro en proceso no cambia', async () => {
      const venta = await pendiente();
      const error = new ApiError(ERRORES_PAGOS.PROCESADOR_NO_DISPONIBLE);
      vi.spyOn(pagosService, 'crearCobro').mockRejectedValue(error);
      vi.spyOn(pagosService, 'consultarEstado').mockRejectedValue(error);
      expect((await registrar({ medioPago: 'DEBITO' }).expect(503)).body.code).toBe('PAGO_PROCESADOR_NO_DISPONIBLE');
      expect(await contexto.orm.em.fork().count(Venta)).toBe(1);
      await confirmar(venta.id).expect(503);
      expect((await obtener(venta.id).expect(200)).body.datos.cobroEnProceso).toBe(true);
    });

    it('requiere el permiso de registrar ventas y una venta pendiente', async () => {
      const { body: cobrada } = await registrar().expect(201);
      expect((await cancelarCobro(cobrada.datos.id).expect(409)).body.code).toBe('VENTA_ESTADO_INVALIDO');
      await cancelarCobro(999_999).expect(404);
      const venta = await pendiente();
      await crearUsuario(contexto.orm, { nombreUsuario: 'consulta', permisos: ['ventas:leer'] });
      await cancelarCobro(venta.id, await iniciarSesion(contexto.app, 'consulta')).expect(403);
    });
  });

  describe('Eventos de la venta', () => {
    it('avisa a los módulos registrados cuando la venta se completa', async () => {
      const avisadas: number[] = [];
      quitar.push(
        registrarManejadorDeVenta({
          evento: 'COMPLETADA',
          modulo: 'prueba',
          manejar: async (ventaId) => {
            avisadas.push(ventaId);
          },
        }),
      );
      const { body: cobrada } = await registrar().expect(201);
      const { body: pendiente } = await registrar({ medioPago: 'DEBITO' }).expect(201);
      expect(avisadas).toEqual([cobrada.datos.id]);
      await confirmar(pendiente.datos.id).expect(200);
      expect(avisadas).toEqual([cobrada.datos.id, pendiente.datos.id]);
    });

    it('si un módulo falla al completarse la venta, la venta no se registra', async () => {
      quitar.push(
        registrarManejadorDeVenta({
          evento: 'COMPLETADA',
          modulo: 'prueba',
          manejar: async () => {
            throw new Error('El pedido no pudo crearse.');
          },
        }),
      );
      await registrar().expect(500);
      expect(await contexto.orm.em.fork().count(Venta)).toBe(0);
      expect(await disponible(variantes[0]!)).toBe(10);
    });
  });

  describe('Descuentos vigentes', () => {
    /** Promoción de prueba: 15 % desde dos unidades de la primera variante. Guarda las consultas que recibe. */
    const consultas: ConsultaDescuento[] = [];
    const conPromocion = () => {
      consultas.length = 0;
      quitar.push(
        registrarProveedorDeDescuentos({
          modulo: 'prueba',
          vigentes: async (lineas) => {
            consultas.push(...lineas);
            return lineas.map((linea) =>
              linea.varianteId === variantes[0] && linea.cantidad >= 2
                ? { nombre: 'Semana de la cristalería', porcentaje: 15 }
                : null,
            );
          },
        }),
      );
    };
    const vigente = (query: Record<string, unknown>) =>
      con(request(contexto.app).get(`${RUTA}/descuento-vigente`)).query(query);

    it('sin un módulo de promociones, la línea que no indica un descuento no lleva ninguno', async () => {
      const { body } = await registrar().expect(201);
      expect(body.datos.lineas[0].descuentoAplicado).toBe(0);
      expect(body.datos).toMatchObject({ totalDescuentos: 0, totalNeto: 9000 });
      const consulta = await vigente({ varianteId: variantes[0], cantidad: 2 }).expect(200);
      expect(consulta.body.datos).toEqual({ varianteId: variantes[0], cantidad: 2, descuento: null });
    });

    it('la línea que no indica un descuento lleva el vigente de su variante para esa cantidad', async () => {
      conPromocion();
      const { body } = await registrar({
        lineas: [
          { varianteId: variantes[0], cantidad: 2 },
          { varianteId: variantes[1], cantidad: 1 },
        ],
      }).expect(201);
      // 2 × 4.500 con 15 % = 7.650; la otra variante no tiene promoción
      expect(body.datos.lineas.map((l: { descuentoAplicado: number }) => l.descuentoAplicado)).toEqual([15, 0]);
      expect(body.datos).toMatchObject({ totalBruto: 13500, totalDescuentos: 1350, totalNeto: 12150 });
      // El proveedor recibe el precio por unidad en centavos
      expect(consultas).toEqual([
        { varianteId: variantes[0], cantidad: 2, precioUnitario: 450_000 },
        { varianteId: variantes[1], cantidad: 1, precioUnitario: 450_000 },
      ]);
      // La línea guarda el porcentaje, congelado con la venta (RNS-VENTA-11)
      const linea = await contexto.orm.em.fork().findOneOrFail(LineaVenta, { variante: variantes[0] });
      expect(linea).toMatchObject({ descuentoAplicado: 15, subtotal: 765_000 });
    });

    it('la cantidad que no alcanza el mínimo de la promoción no lleva descuento', async () => {
      conPromocion();
      const { body } = await registrar({ lineas: [{ varianteId: variantes[0], cantidad: 1 }] }).expect(201);
      expect(body.datos.lineas[0].descuentoAplicado).toBe(0);
    });

    it('el descuento que indica quien registra la venta reemplaza al vigente', async () => {
      conPromocion();
      const manual = await registrar({
        lineas: [{ varianteId: variantes[0], cantidad: 2, descuentoAplicado: 5 }],
      }).expect(201);
      expect(manual.body.datos.lineas[0].descuentoAplicado).toBe(5);
      expect(manual.body.datos.totalNeto).toBe(8550);
      // Indicar 0 quita la promoción de la línea
      const sinDescuento = await registrar({
        lineas: [{ varianteId: variantes[0], cantidad: 2, descuentoAplicado: 0 }],
      }).expect(201);
      expect(sinDescuento.body.datos.lineas[0].descuentoAplicado).toBe(0);
      // Por una línea con descuento indicado no se consulta la promoción
      expect(consultas).toEqual([]);
    });

    it('el precio puntual de la línea es el que recibe el módulo de promociones', async () => {
      conPromocion();
      const { body } = await registrar({
        lineas: [{ varianteId: variantes[0], cantidad: 2, precioUnitario: 4000 }],
      }).expect(201);
      expect(consultas).toEqual([{ varianteId: variantes[0], cantidad: 2, precioUnitario: 400_000 }]);
      expect(body.datos.totalNeto).toBe(6800);
    });

    it('GET /descuento-vigente informa la promoción de una línea que se está cargando', async () => {
      conPromocion();
      const { body } = await vigente({ varianteId: variantes[0], cantidad: 3 }).expect(200);
      expect(body.datos).toEqual({
        varianteId: variantes[0],
        cantidad: 3,
        descuento: { nombre: 'Semana de la cristalería', porcentaje: 15 },
      });
      expect((await vigente({ varianteId: variantes[0], cantidad: 1 }).expect(200)).body.datos.descuento).toBeNull();
      await vigente({ varianteId: variantes[0], cantidad: 3, precioUnitario: 3999.5 }).expect(200);
      expect(consultas.at(-1)).toEqual({ varianteId: variantes[0], cantidad: 3, precioUnitario: 399_950 });
    });

    it('GET /descuento-vigente valida la línea y exige el permiso de registrar ventas', async () => {
      const invalida = await vigente({ varianteId: variantes[0], cantidad: 0 }).expect(400);
      expect(invalida.body).toMatchObject({ code: 'VALIDACION', campos: { cantidad: 'FUERA_DE_RANGO' } });
      await vigente({ varianteId: 999999, cantidad: 1 }).expect(404);
      await crearUsuario(contexto.orm, { nombreUsuario: 'consulta', permisos: ['ventas:leer'] });
      const consulta = await iniciarSesion(contexto.app, 'consulta');
      await request(contexto.app)
        .get(`${RUTA}/descuento-vigente`)
        .set('Cookie', consulta)
        .query({ varianteId: variantes[0], cantidad: 1 })
        .expect(403);
    });

    it('una variante inactiva no tiene descuento vigente', async () => {
      conPromocion();
      await contexto.orm.em.fork().nativeUpdate(ProductoVariante, { id: variantes[0] }, { activo: false });
      const { body } = await vigente({ varianteId: variantes[0], cantidad: 2 }).expect(200);
      expect(body.datos.descuento).toBeNull();
      expect(consultas).toEqual([]);
    });

    it('un porcentaje fuera de rango del módulo de promociones impide registrar la venta', async () => {
      quitar.push(
        registrarProveedorDeDescuentos({
          modulo: 'prueba',
          vigentes: async (lineas) => lineas.map(() => ({ nombre: 'Promoción inválida', porcentaje: 120 })),
        }),
      );
      await registrar().expect(500);
      expect(await contexto.orm.em.fork().count(Venta)).toBe(0);
    });
  });

  describe('GET /api/ventas', () => {
    it('lista las ventas de la más reciente a la más antigua, con sus filtros', async () => {
      const { body: primera } = await registrar().expect(201);
      const { body: segunda } = await registrar({
        canal: 'REDES_SOCIALES',
        medioPago: 'DEBITO',
        lineas: [{ varianteId: variantes[1], cantidad: 1 }],
        receptor: { cuit: '20123456786', razonSocial: 'Juan Pérez', condicionIva: 'RESPONSABLE_INSCRIPTO', domicilio: 'San Martín 1240, Rafaela' },
      }).expect(201);

      const listar = (query: Record<string, unknown> = {}) =>
        con(request(contexto.app).get(RUTA)).query(query).expect(200);
      const todas = await listar();
      expect(todas.body).toMatchObject({ total: 2, pagina: 1 });
      expect(todas.body.datos.map((v: { id: number }) => v.id)).toEqual([segunda.datos.id, primera.datos.id]);
      expect(todas.body.datos[1]).toEqual({
        id: primera.datos.id,
        numero: primera.datos.numero,
        fecha: expect.any(String),
        estado: 'ENTREGADA',
        estadoFacturacion: 'SIN_FACTURAR',
        canal: 'MOSTRADOR',
        medioPago: 'EFECTIVO',
        totalNeto: 9000,
        unidades: 2,
        vendedor: 'prueba',
        cliente: null,
        motivoRechazoFactura: null,
      });

      const ids = async (query: Record<string, unknown>) =>
        (await listar(query)).body.datos.map((v: { id: number }) => v.id);
      expect(await ids({ estado: 'PENDIENTE' })).toEqual([segunda.datos.id]);
      expect(await ids({ canal: 'MOSTRADOR' })).toEqual([primera.datos.id]);
      expect(await ids({ medioPago: 'DEBITO' })).toEqual([segunda.datos.id]);
      expect(await ids({ estadoFacturacion: 'PENDIENTE_FACTURACION' })).toEqual([segunda.datos.id]);
      expect(await ids({ vendedorId })).toHaveLength(2);
      expect(await ids({ q: primera.datos.numero })).toEqual([primera.datos.id]);
      expect(await ids({ q: 'pérez' })).toEqual([segunda.datos.id]);
      expect(await ids({ q: '20-12345678-6' })).toEqual([segunda.datos.id]);
      expect(await ids({ orden: 'total', direccion: 'asc' })).toEqual([segunda.datos.id, primera.datos.id]);
      expect(await ids({ hasta: '2020-01-01T00:00:00-03:00' })).toEqual([]);
      expect(await ids({ desde: '2020-01-01T00:00:00-03:00' })).toHaveLength(2);
    });

    it('lista como vendedores a los usuarios que registraron al menos una venta, para quien consulta el historial', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'consulta', permisos: ['ventas:leer'] });
      const consulta = await iniciarSesion(contexto.app, 'consulta');
      const vendedores = (query: Record<string, unknown> = {}) =>
        request(contexto.app).get(`${RUTA}/vendedores`).set('Cookie', consulta).query(query).expect(200);
      // Sin ventas no hay vendedores: un usuario no figura por el solo hecho de existir
      expect((await vendedores()).body).toMatchObject({ datos: [], total: 0 });

      await registrar().expect(201);
      await registrar().expect(201);
      const { body } = await vendedores();
      expect(body).toMatchObject({ total: 1, pagina: 1 });
      expect(body.datos).toEqual([{ id: vendedorId, nombreUsuario: 'prueba' }]);
      expect((await vendedores({ q: 'pru' })).body.total).toBe(1);
      expect((await vendedores({ q: 'consulta' })).body.total).toBe(0);

      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar'] });
      const vendedora = await iniciarSesion(contexto.app, 'vendedora');
      await request(contexto.app).get(`${RUTA}/vendedores`).set('Cookie', vendedora).expect(403);
    });

    it('RNS-MOV-08: los movimientos de stock informan la venta que los originó y se filtran por ella', async () => {
      const { body: venta } = await registrar().expect(201);
      await registrar({ lineas: [{ varianteId: variantes[1], cantidad: 1 }] }).expect(201);
      await crearUsuario(contexto.orm, { nombreUsuario: 'deposito', permisos: ['stock:leer'] });
      const deposito = await iniciarSesion(contexto.app, 'deposito');
      const movimientos = (query: Record<string, unknown>) =>
        request(contexto.app).get('/api/stock/movimientos').set('Cookie', deposito).query(query).expect(200);

      const deLaVenta = await movimientos({ ventaId: venta.datos.id });
      expect(deLaVenta.body.total).toBe(1);
      expect(deLaVenta.body.datos[0]).toMatchObject({
        tipo: 'VENTA_MOSTRADOR',
        cantidad: -2,
        varianteId: variantes[0],
        ventaId: venta.datos.id,
        venta: venta.datos.numero,
      });
      // Los movimientos que no nacen de una venta no la informan
      const ajustes = await movimientos({ tipo: 'AJUSTE_INVENTARIO' });
      expect(ajustes.body.total).toBeGreaterThan(0);
      for (const ajuste of ajustes.body.datos) expect(ajuste).toMatchObject({ ventaId: null, venta: null });
      expect((await movimientos({ ventaId: 999999 })).body.total).toBe(0);
    });

    it('el historial requiere el permiso de leer ventas; quien registra consulta la venta por su id', async () => {
      const { body } = await registrar().expect(201);
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar'] });
      const vendedora = await iniciarSesion(contexto.app, 'vendedora');
      await request(contexto.app).get(RUTA).set('Cookie', vendedora).expect(403);
      await request(contexto.app).get(`${RUTA}/${body.datos.id}`).set('Cookie', vendedora).expect(200);
      await request(contexto.app).get(`${RUTA}/999999`).set('Cookie', vendedora).expect(404);
    });
  });

  describe('Catálogos del mostrador', () => {
    it('quien registra ventas consulta los canales, los medios de pago y los datos fiscales', async () => {
      await crearUsuario(contexto.orm, { nombreUsuario: 'vendedora', permisos: ['ventas:registrar'] });
      const vendedora = await iniciarSesion(contexto.app, 'vendedora');
      await request(contexto.app).get('/api/canales-de-venta').set('Cookie', vendedora).expect(200);
      await request(contexto.app).get('/api/medios-de-pago').set('Cookie', vendedora).expect(200);
      await request(contexto.app).get('/api/datos-fiscales').set('Cookie', vendedora).expect(200);
    });
  });
});
