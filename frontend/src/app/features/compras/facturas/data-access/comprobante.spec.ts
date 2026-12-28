import {
  conceptoDeIncidencia,
  cuotasDe,
  diferenciaConLineas,
  incidenciaDeConcepto,
  itemsDeRemitos,
  maximoConTolerancia,
  textoDeImpedimento,
} from './comprobante';
import { RemitoPorFacturarDto } from './models/comprobante.dto';

describe('Reglas de los comprobantes de proveedores', () => {
  it('reparte el total en cuotas y la última absorbe la diferencia', () => {
    const cuotas = cuotasDe(
      100,
      { cantidadCuotas: 3, diasPrimeraCuota: 30, diasEntreCuotas: 30 },
      '2026-12-01',
    );
    expect(cuotas.map((c) => c.importe)).toEqual([33.33, 33.33, 33.34]);
    expect(cuotas[0].vencimiento).toBe('2026-12-31');
  });

  it('redondea hacia abajo el máximo que admite una tolerancia', () => {
    expect(maximoConTolerancia(99.99, 5)).toBe(104.98);
  });

  it('compara el neto más el exento con las líneas, sin el IVA', () => {
    const importes = {
      importeNeto: 80,
      importeExento: 20,
      importeIva: 16.8,
      importePercepciones: 0,
    };
    expect(diferenciaConLineas(importes, 100)).toBe(0);
    expect(diferenciaConLineas(importes, 99.5)).toBe(0.5);
  });

  it('suma un ítem que está en varios remitos y excluye los de otra orden', () => {
    const linea = (cambios: object) =>
      ({
        lineaOrdenId: 1,
        ordenId: 77,
        varianteId: 10,
        codigoSku: 'CRI-077',
        productoId: 1,
        producto: 'Copa de vino',
        color: null,
        material: null,
        tamanio: null,
        pendiente: 10,
        maximo: null,
        precioUnitario: 100,
        precioMaximo: 105,
        ...cambios,
      }) as RemitoPorFacturarDto['lineas'][number];
    const items = itemsDeRemitos(
      [
        { lineas: [linea({})] },
        { lineas: [linea({ pendiente: 5 }), linea({ lineaOrdenId: 9, ordenId: 78 })] },
      ],
      77,
    );
    expect(items).toHaveLength(1);
    expect(items[0].pendiente).toBe(15);
  });

  it('identifica la incidencia que cubre una línea de nota de crédito', () => {
    expect(incidenciaDeConcepto(conceptoDeIncidencia(31))).toBe(31);
    expect(incidenciaDeConcepto('UNIDADES')).toBeNull();
  });

  it('explica por qué un comprobante no puede anularse', () => {
    expect(textoDeImpedimento('CON_PAGOS')).toContain('compromisos pagados');
    expect(textoDeImpedimento('SALDO_UTILIZADO')).toContain('saldo a favor');
    expect(textoDeImpedimento(null)).toBeNull();
  });
});
