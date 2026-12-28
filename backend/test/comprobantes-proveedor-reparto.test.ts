import { describe, expect, it } from 'vitest';
import { denominacionDe } from '../src/modules/comprobantes-proveedor/comprobantes-proveedor.denominacion';
import {
  LetraComprobanteProveedor,
  TipoComprobanteProveedor,
} from '../src/modules/comprobantes-proveedor/comprobante-proveedor.entity';
import { repartir } from '../src/modules/comprobantes-proveedor/comprobantes-proveedor.reparto';
import { rangoFacturable, repartoDeReposiciones } from '../src/modules/recepciones/recepciones.reposicion';
import { maximoConTolerancia } from '../src/modules/tolerancias-compra/tolerancias-compra.aprobacion';

const CLAVE = 'orden:1';
const factura = (id: number, neta: number, imputada = false) => ({
  id,
  imputada,
  lineas: [{ id: id * 10, clave: CLAVE, neta }],
});
const item = (recepcionId: number, declarado: number) => ({ recepcionId, clave: CLAVE, declarado });

describe('Reparto de los remitos entre las facturas de un grupo', () => {
  it('una factura igual al remito queda cubierta', () => {
    const { lineas, sinFactura } = repartir([factura(1, 10)], [item(1, 10)]);
    expect(lineas.get(10)).toEqual({ remito: 10, sinRemito: 0, sinFactura: 0, esperaFactura: false });
    expect(sinFactura.size).toBe(0);
  });

  it('informa lo que espera un remito y lo que espera una factura', () => {
    expect(repartir([factura(1, 10)], [item(1, 6)]).lineas.get(10)).toEqual({ remito: 6, sinRemito: 4, sinFactura: 0, esperaFactura: false });
    const { lineas, sinFactura } = repartir([factura(1, 6)], [item(1, 10)]);
    expect(lineas.get(10)).toEqual({ remito: 10, sinRemito: 0, sinFactura: 4, esperaFactura: true });
    expect(sinFactura.get(`1|${CLAVE}`)).toBe(4);
  });

  it('cubre primero a las facturas imputadas y después a las demás por orden de registro', () => {
    const { lineas } = repartir([factura(1, 5), factura(2, 5, true), factura(3, 5)], [item(1, 10)]);
    expect(lineas.get(20)!.sinRemito).toBe(0);
    expect(lineas.get(10)!.sinRemito).toBe(0);
    expect(lineas.get(30)).toEqual({ remito: 0, sinRemito: 5, sinFactura: 0, esperaFactura: false });
  });

  it('lo que falta facturar queda en los últimos remitos', () => {
    const { sinFactura } = repartir([factura(1, 12)], [item(1, 10), item(2, 10)]);
    expect([...sinFactura]).toEqual([[`2|${CLAVE}`, 8]]);
  });

  it('con una reposición, la línea está cubierta entre el mínimo y el máximo facturables', () => {
    const rangos = new Map([[CLAVE, { minimo: 10, maximo: 12 }]]);
    const items = [item(1, 10), item(2, 2)];
    expect(repartir([factura(1, 10)], items, rangos).lineas.get(10)).toMatchObject({ sinRemito: 0, sinFactura: 0 });
    expect(repartir([factura(1, 12)], items, rangos).lineas.get(10)).toMatchObject({ sinRemito: 0, sinFactura: 0 });
    expect(repartir([factura(1, 13)], items, rangos).lineas.get(10)).toMatchObject({ sinRemito: 1 });
  });
});

describe('Remitos de reposición', () => {
  it('un remito repone como máximo lo liberado antes y con seguridad lo que excede a lo solicitado', () => {
    const remitos = repartoDeReposiciones(
      [
        { recepcionId: 1, declarado: 10, liberado: 4 },
        { recepcionId: 2, declarado: 4, liberado: 0 },
      ],
      10,
    );
    expect(remitos[1]).toMatchObject({ reponeMaximo: 4, repuestoEnLinea: 4 });
    expect(rangoFacturable(remitos, new Set([1, 2]))).toEqual({ minimo: 10, maximo: 10 });
    // El segundo remito solo repone: no tiene nada para facturar
    expect(rangoFacturable(remitos, new Set([2]))).toEqual({ minimo: 0, maximo: 0 });
  });

  it('si la suma no supera lo solicitado, puede ser reposición o entrega nueva', () => {
    const remitos = repartoDeReposiciones(
      [
        { recepcionId: 1, declarado: 6, liberado: 2 },
        { recepcionId: 2, declarado: 4, liberado: 0 },
      ],
      10,
    );
    expect(rangoFacturable(remitos, new Set([1, 2]))).toEqual({ minimo: 8, maximo: 10 });
  });
});

describe('Denominación y tolerancias', () => {
  it('nombra la factura y la nota de crédito con su letra, punto de venta y número', () => {
    const numeracion = { letra: LetraComprobanteProveedor.A, puntoVenta: 1, numero: 1234 };
    expect(denominacionDe({ tipo: TipoComprobanteProveedor.FACTURA, ...numeracion })).toBe('FA-A 0001-00001234');
    expect(denominacionDe({ tipo: TipoComprobanteProveedor.NOTA_CREDITO, ...numeracion, puntoVenta: 12345 })).toBe(
      'NC-A 12345-00001234',
    );
  });

  it('el máximo con tolerancia se redondea hacia abajo y no pasa por punto flotante', () => {
    expect(maximoConTolerancia(48, 5)).toBe(50);
    expect(maximoConTolerancia(10_000, 2.5)).toBe(10_250);
    expect(maximoConTolerancia(999_999_999_999, 100)).toBe(1_999_999_999_998);
  });
});
