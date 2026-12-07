import { LineaTicket, atributosDe, calcularTicket } from './ticket';

function linea(cambios: Partial<LineaTicket> = {}): LineaTicket {
  return {
    varianteId: 1,
    producto: 'Producto',
    codigoSku: 'PRO-0001-UNI',
    atributos: '',
    disponible: 10,
    precioLista: 4500,
    precioUnitario: 4500,
    cantidad: 2,
    descuento: 0,
    ...cambios,
  };
}

describe('calcularTicket', () => {
  it('con precios que incluyen el IVA, lo informa sin sumarlo al total', () => {
    const totales = calcularTicket([linea()], { alicuotaIvaGeneral: 21, preciosIncluyenIva: true });
    expect(totales).toMatchObject({ bruto: 9000, descuentos: 0, iva: 1561.98, total: 9000 });
    expect(totales.subtotales).toEqual([9000]);
  });

  it('con precios netos, suma el IVA al total', () => {
    const totales = calcularTicket([linea()], {
      alicuotaIvaGeneral: 21,
      preciosIncluyenIva: false,
    });
    expect(totales).toMatchObject({ bruto: 9000, iva: 1890, total: 10890 });
  });

  it('aplica el descuento de cada línea sobre su bruto y redondea al centavo', () => {
    const totales = calcularTicket(
      [linea({ precioUnitario: 99.99, cantidad: 3, descuento: 12.5 }), linea({ varianteId: 2 })],
      { alicuotaIvaGeneral: 21, preciosIncluyenIva: true },
    );
    // 299,97 × 12,5 % = 37,49625 → 37,50
    expect(totales.subtotales).toEqual([262.47, 9000]);
    expect(totales).toMatchObject({ productos: 2, unidades: 5, bruto: 9299.97, descuentos: 37.5 });
    expect(totales.total).toBe(9262.47);
  });

  it('sin líneas, todos los importes valen 0', () => {
    expect(calcularTicket([], null)).toMatchObject({ productos: 0, unidades: 0, total: 0 });
  });
});

describe('atributosDe', () => {
  it('une los atributos informados de la variante', () => {
    expect(atributosDe({ color: 'Ámbar', material: null, tamanio: '350 ml' })).toBe(
      'Ámbar · 350 ml',
    );
  });

  it('RNS-VENTA-15: suma el envío al total, sin descuentos y con la alícuota general', () => {
    const lineas = [linea({ descuento: 10 })];
    const conIva = calcularTicket(
      lineas,
      { alicuotaIvaGeneral: 21, preciosIncluyenIva: true },
      1210,
    );
    expect(conIva).toMatchObject({ descuentos: 900, envio: 1210, iva: 1615.79, total: 9310 });

    const neto = calcularTicket(
      lineas,
      { alicuotaIvaGeneral: 21, preciosIncluyenIva: false },
      1000,
    );
    expect(neto).toMatchObject({ envio: 1000, iva: 1911, total: 11011 });
  });
});
