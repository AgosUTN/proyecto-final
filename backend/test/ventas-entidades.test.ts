import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { CanalVenta, NombreCanalVenta } from '../src/modules/canales-venta/canal-venta.entity';
import { canalesVentaService } from '../src/modules/canales-venta/canales-venta.service';
import { Categoria } from '../src/modules/categorias/categoria.entity';
import {
  Comprobante,
  LetraComprobante,
  MonedaComprobante,
  TipoComprobante,
} from '../src/modules/comprobantes/comprobante.entity';
import { MedioPago, NombreMedioPago } from '../src/modules/medios-pago/medio-pago.entity';
import { mediosPagoService } from '../src/modules/medios-pago/medios-pago.service';
import { Proveedor } from '../src/modules/proveedores/proveedor.entity';
import { TipoMovimientoStock } from '../src/modules/stock/movimiento-stock.entity';
import { StockDisponible } from '../src/modules/stock/stock-disponible.entity';
import { stockService } from '../src/modules/stock/stock.service';
import { Cuota } from '../src/modules/ventas/cuota.entity';
import { EstadoLineaVenta, LineaVenta } from '../src/modules/ventas/linea-venta.entity';
import { EstadoFacturacion, EstadoVenta, Venta } from '../src/modules/ventas/venta.entity';
import { em } from '../src/shared/db/orm';
import { TipoDocumento } from '../src/shared/tipo-documento';
import { usarContextoDePrueba } from './apoyo/contexto';
import { sesionCon } from './apoyo/datos';

const CUIT_NEGOCIO = '30712345671';

describe('Entidades de venta', () => {
  const contexto = usarContextoDePrueba();
  let varianteId: number;

  beforeEach(async () => {
    await contexto.enContexto(async () => {
      await canalesVentaService.asegurarCatalogo();
      await mediosPagoService.asegurarCatalogo();
    });
    const cookie = await sesionCon(contexto.orm, contexto.app, ['stock:ajustar', 'productos:editar', 'precios:editar']);
    const fork = contexto.orm.em.fork();
    const categoria = fork.create(Categoria, { nombre: 'Cristalería', descripcion: 'Copas y vasos.', padre: null });
    const proveedor = fork.create(Proveedor, {
      razonSocial: 'Cristalería Rigolleau S.A.',
      cuit: CUIT_NEGOCIO,
      email: 'ventas@rigolleau.test',
      telefono: '011 4000-1234',
      plazoEntregaDias: 5,
      metodosPago: 'TRANSFERENCIA',
      condicionTributaria: 'IVA',
      montoMinimoCompra: 0,
    } as never);
    await fork.flush();

    const { body } = await request(contexto.app)
      .post('/api/productos')
      .set('Cookie', cookie)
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
        variantes: [{ color: 'Ámbar', material: null, tamanio: '350 ml', altoCm: null, anchoCm: null, largoCm: null }],
      })
      .expect(201);
    varianteId = body.datos.variantes[0].id;
    await request(contexto.app)
      .post(`/api/stock/${varianteId}/ajustar`)
      .set('Cookie', cookie)
      .send({ modo: 'DIFERENCIA', tipo: 'AJUSTE_INVENTARIO', cantidad: 10, motivo: 'Conteo inicial del depósito.' })
      .expect(200);
  });

  /** Venta de mostrador en efectivo: dos copas de $4.500, con su línea y su cuota única. */
  const crearVenta = async () => {
    const fork = contexto.orm.em.fork();
    const venta = fork.create(Venta, {
      totalBruto: 900000,
      totalDescuentos: 0,
      totalImpuestos: 156198,
      totalEnvio: 0,
      totalNeto: 900000,
      estado: EstadoVenta.ENTREGADA,
      estadoFacturacion: EstadoFacturacion.SIN_FACTURAR,
      canal: await fork.findOneOrFail(CanalVenta, { nombre: NombreCanalVenta.MOSTRADOR }),
      medioPago: await fork.findOneOrFail(MedioPago, { nombre: NombreMedioPago.EFECTIVO }),
    });
    const linea = fork.create(LineaVenta, {
      venta,
      variante: varianteId,
      cantidad: 2,
      precioUnitarioVendido: 450000,
      descuentoAplicado: 0,
      subtotal: 900000,
      alicuotaIva: 21,
      estado: EstadoLineaVenta.VIGENTE,
    });
    fork.create(Cuota, { venta, numeroCuota: 1, importe: 900000, fechaVencimiento: '2026-12-06', fechaPago: new Date() });
    await fork.flush();
    return { ventaId: venta.id, lineaId: linea.id };
  };

  const crearComprobante = (ventaId: number, datos: Partial<Comprobante> = {}) => {
    const fork = contexto.orm.em.fork();
    const comprobante = fork.create(Comprobante, {
      venta: ventaId,
      tipo: TipoComprobante.TICKET,
      letra: LetraComprobante.NO_APLICA,
      cuitEmisor: CUIT_NEGOCIO,
      puntoVenta: 1,
      numero: 1,
      importeNeto: 743802,
      importeExento: 0,
      importeIva: 156198,
      importeTotal: 900000,
      ...datos,
    } as never);
    return fork.flush().then(() => comprobante);
  };

  const disponible = async () =>
    (await contexto.orm.em.fork().findOneOrFail(StockDisponible, { variante: varianteId })).cantidadDisponible;

  it('guarda una venta con su línea, su cuota y su ticket, con los importes en centavos', async () => {
    const { ventaId } = await crearVenta();
    await crearComprobante(ventaId);

    const venta = await contexto.orm.em
      .fork()
      .findOneOrFail(Venta, ventaId, { populate: ['lineas', 'cuotas', 'comprobantes', 'canal', 'medioPago'] });
    expect(venta.totalNeto).toBe(900000);
    expect(venta.estado).toBe(EstadoVenta.ENTREGADA);
    expect(venta.estadoFacturacion).toBe(EstadoFacturacion.SIN_FACTURAR);
    expect(venta.canal.nombre).toBe(NombreCanalVenta.MOSTRADOR);
    expect(venta.clienteMayorista ?? null).toBeNull();
    expect(venta.lineas).toHaveLength(1);
    expect(venta.lineas[0]!.descuentoAplicado).toBe(0);
    expect(venta.lineas[0]!.alicuotaIva).toBe(21);
    expect(venta.cuotas[0]!.fechaVencimiento).toBe('2026-12-06');
    expect(venta.comprobantes[0]!.moneda).toBe(MonedaComprobante.ARS);
    expect(venta.comprobantes[0]!.cotizacion).toBe(1);

    // En la base, los importes son DECIMAL(12,2) (convenciones, sección 7.1)
    const [fila] = await contexto.orm.em.fork().execute('select total_neto, total_impuestos from venta');
    expect(fila).toEqual({ total_neto: '9000.00', total_impuestos: '1561.98' });
  });

  it('RNS-CMP-07: rechaza dos comprobantes con el mismo punto de venta, tipo, letra y número', async () => {
    const { ventaId } = await crearVenta();
    await crearComprobante(ventaId);
    await expect(crearComprobante(ventaId)).rejects.toThrow();
    // Otro tipo o letra numera por separado
    await expect(
      crearComprobante(ventaId, { tipo: TipoComprobante.FACTURA, letra: LetraComprobante.B }),
    ).resolves.toBeDefined();
  });

  it('RNS-CMP-02: una nota de crédito referencia su comprobante original', async () => {
    const { ventaId } = await crearVenta();
    const factura = await crearComprobante(ventaId, { tipo: TipoComprobante.FACTURA, letra: LetraComprobante.B });
    await crearComprobante(ventaId, {
      tipo: TipoComprobante.NOTA_CREDITO,
      letra: LetraComprobante.B,
      comprobanteOriginal: factura.id as never,
    });

    const original = await contexto.orm.em.fork().findOneOrFail(Comprobante, factura.id, { populate: ['notas'] });
    expect(original.notas).toHaveLength(1);
    expect(original.notas[0]!.tipo).toBe(TipoComprobante.NOTA_CREDITO);
    expect(original.comprobanteOriginal ?? null).toBeNull();
  });

  it('RNS-CMP-02: la nota de crédito de un ticket lleva su letra y numera por separado', async () => {
    const { ventaId } = await crearVenta();
    const ticket = await crearComprobante(ventaId);
    const nota = await crearComprobante(ventaId, {
      tipo: TipoComprobante.NOTA_CREDITO,
      comprobanteOriginal: ticket.id as never,
    });

    const guardada = await contexto.orm.em
      .fork()
      .findOneOrFail(Comprobante, nota.id, { populate: ['comprobanteOriginal'] });
    expect(guardada.letra).toBe(LetraComprobante.NO_APLICA);
    expect(guardada.numero).toBe(1);
    expect(guardada.comprobanteOriginal!.tipo).toBe(TipoComprobante.TICKET);
    expect(guardada.tipoAutorizacion ?? null).toBeNull();
  });

  it('guarda el documento del comprador sin CUIT en la venta y en su factura', async () => {
    const { ventaId } = await crearVenta();
    const fork = contexto.orm.em.fork();
    const venta = await fork.findOneOrFail(Venta, ventaId);
    venta.tipoDocumentoReceptor = TipoDocumento.DNI;
    venta.numeroDocumentoReceptor = '28456123';
    await fork.flush();
    const factura = await crearComprobante(ventaId, {
      tipo: TipoComprobante.FACTURA,
      letra: LetraComprobante.B,
      tipoDocumentoReceptor: TipoDocumento.DNI,
      numeroDocumentoReceptor: '28456123',
    });

    const leida = await contexto.orm.em.fork().findOneOrFail(Venta, ventaId);
    expect(leida.tipoDocumentoReceptor).toBe(TipoDocumento.DNI);
    expect(leida.numeroDocumentoReceptor).toBe('28456123');
    expect(leida.cuitReceptor ?? null).toBeNull();
    const guardada = await contexto.orm.em.fork().findOneOrFail(Comprobante, factura.id);
    expect(guardada.tipoDocumentoReceptor).toBe(TipoDocumento.DNI);
    expect(guardada.numeroDocumentoReceptor).toBe('28456123');
  });

  it('rechaza dos cuotas con el mismo número en una venta', async () => {
    const { ventaId } = await crearVenta();
    const fork = contexto.orm.em.fork();
    fork.create(Cuota, { venta: ventaId, numeroCuota: 1, importe: 100, fechaVencimiento: '2027-01-06' });
    await expect(fork.flush()).rejects.toThrow();
  });

  it('RNS-VMO-01: el movimiento de una venta queda asociado con su línea', async () => {
    const { lineaId } = await crearVenta();
    await contexto.enContexto(async () => {
      const linea = await em().findOneOrFail(LineaVenta, lineaId, { populate: ['variante'] });
      await stockService.registrarMovimiento({
        variante: linea.variante,
        tipo: TipoMovimientoStock.VENTA_MOSTRADOR,
        cantidad: -linea.cantidad,
        lineaVenta: linea,
      });
    });

    const linea = await contexto.orm.em.fork().findOneOrFail(LineaVenta, lineaId, { populate: ['movimientos'] });
    expect(linea.movimientos).toHaveLength(1);
    expect(linea.movimientos[0]!.cantidad).toBe(-2);
    expect(await disponible()).toBe(8);
  });

  it('RNS-MOV-06: los movimientos de redes sociales y de venta mayorista llevan cantidad negativa', async () => {
    for (const tipo of [TipoMovimientoStock.VENTA_REDES_SOCIALES, TipoMovimientoStock.VENTA_MAYORISTA]) {
      await expect(
        contexto.enContexto(async () =>
          stockService.registrarMovimiento({ variante: { id: varianteId } as never, tipo, cantidad: 1 }),
        ),
      ).rejects.toThrow('RNS-MOV-06');
      await contexto.enContexto(async () =>
        stockService.registrarMovimiento({ variante: { id: varianteId } as never, tipo, cantidad: -1 }),
      );
    }
    expect(await disponible()).toBe(8);
  });
});
