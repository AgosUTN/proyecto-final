import { AcreditacionDto } from './models/ventas.dto';
import {
  LineaAcreditable,
  alStockPropuesto,
  aplicarACuotas,
  importeDevuelto,
  importesDeAjuste,
  importesDeDevolucion,
} from './nota-credito';

function linea(cambios: Partial<LineaAcreditable> = {}): LineaAcreditable {
  return {
    lineaVentaId: 1,
    producto: 'Copa de vino',
    codigoSku: 'CRI-077-AMB-350',
    color: null,
    material: null,
    tamanio: null,
    cantidad: 3,
    devueltas: 0,
    enTramite: 0,
    importe: 100,
    importeAcreditado: 0,
    alicuotaIva: 21,
    ...cambios,
  };
}

function acreditacion(cambios: Partial<AcreditacionDto> = {}): AcreditacionDto {
  return {
    ventaId: 412,
    venta: 'V-00412',
    motivo: null,
    comprobante: {
      id: 9,
      tipo: 'FACTURA',
      letra: 'B',
      denominacion: 'Factura B 0001-00000007',
      fechaEmision: '2026-12-01T12:00:00.000Z',
      importeTotal: 121,
      importeIva: 21,
      cuitReceptor: null,
      razonSocialReceptor: null,
      tipoDocumentoReceptor: null,
      numeroDocumentoReceptor: null,
    },
    saldo: 121,
    arrepentimiento: null,
    lineas: [linea({ importe: 121, cantidad: 1 })],
    envio: { importe: 0, acreditado: 0, alicuotaIva: 21 },
    formasReintegro: ['DINERO_EFECTIVO', 'TRANSFERENCIA_BANCARIA'],
    reintegrable: null,
    cuotasPendientes: [],
    ...cambios,
  };
}

describe('importes de una nota de crédito', () => {
  it('acredita la proporción de lo pagado y la última devolución toma el resto', () => {
    expect(importeDevuelto(linea(), 1)).toBe(33.33);
    expect(importeDevuelto(linea({ devueltas: 2, importeAcreditado: 66.66 }), 1)).toBe(33.34);
    expect(importeDevuelto(linea(), 3)).toBe(100);
  });

  it('una unidad defectuosa o dañada no vuelve al stock', () => {
    expect(alStockPropuesto(2, 'DEFECTO_FABRICACION')).toBe(0);
    expect(alStockPropuesto(2, 'DANADO_EN_ENVIO')).toBe(0);
    expect(alStockPropuesto(2, 'CAMBIO_OPINION')).toBe(2);
  });

  it('suma el envío y calcula el IVA contenido de cada alícuota', () => {
    const importes = importesDeDevolucion(
      acreditacion({
        saldo: 1000,
        lineas: [
          linea({ importe: 121, cantidad: 1 }),
          linea({ lineaVentaId: 2, importe: 110.5, cantidad: 1, alicuotaIva: 10.5 }),
        ],
        envio: { importe: 121, acreditado: 0, alicuotaIva: 21 },
      }),
      new Map([
        [1, 1],
        [2, 1],
      ]),
      true,
    );
    expect(importes).toEqual({
      productos: 231.5,
      envio: 121,
      total: 352.5,
      iva: [
        { alicuota: 21, importe: 42 },
        { alicuota: 10.5, importe: 10.5 },
      ],
    });
  });

  it('la devolución no supera el saldo del comprobante', () => {
    const importes = importesDeDevolucion(acreditacion({ saldo: 100 }), new Map([[1, 1]]), false);
    expect(importes.productos).toBe(121);
    expect(importes.total).toBe(100);
  });

  it('el IVA de un ajuste es proporcional al del comprobante', () => {
    expect(importesDeAjuste(acreditacion(), 12.1).iva).toEqual([{ alicuota: 21, importe: 2.1 }]);
  });

  it('descuenta las cuotas sin cobrar por vencimiento y devuelve el resto', () => {
    const cuotas = [
      { numeroCuota: 2, fechaVencimiento: '2026-12-27', saldo: 35 },
      { numeroCuota: 3, fechaVencimiento: '2027-01-27', saldo: 60 },
    ];
    expect(aplicarACuotas(cuotas, 50)).toEqual({
      descuentos: [
        { numeroCuota: 2, importe: 35 },
        { numeroCuota: 3, importe: 15 },
      ],
      aDevolver: 0,
    });
    expect(aplicarACuotas(cuotas, 100).aDevolver).toBe(5);
  });
});
