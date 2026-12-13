import { LineaOrdenCompraDto } from './models/orden-compra.dto';
import {
  cierreDeOracion,
  stockDeVariante,
  accionesDe,
  diaDeHoy,
  faltanteDelMinimo,
  nombreVariante,
  notaDeTotales,
  situacionDe,
  subtotalDe,
  sumarDias,
  textoDelPlan,
  totalesDe,
} from './orden-compra';

function linea(cambios: Partial<LineaOrdenCompraDto> = {}): LineaOrdenCompraDto {
  return {
    id: 1,
    varianteId: 10,
    codigoSku: 'CRI-077-AMB-350',
    productoId: 1,
    producto: 'Copa de vino',
    tipo: 'BIEN',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    cantidadSolicitada: 48,
    precioUnitario: 4950,
    subtotal: 237600,
    cantidadRecibida: 0,
    cantidadConsumida: 0,
    cantidadFacturada: 0,
    cantidadPendiente: 48,
    ...cambios,
  };
}

describe('Cálculos de la orden de compra', () => {
  it('el subtotal es cantidad por precio, sin errores de redondeo, y falta mientras la línea está incompleta', () => {
    expect(subtotalDe({ cantidadSolicitada: 3, precioUnitario: 0.1 })).toBe(0.3);
    expect(subtotalDe({ cantidadSolicitada: 48, precioUnitario: 4950 })).toBe(237600);
    expect(subtotalDe({ cantidadSolicitada: null, precioUnitario: 4950 })).toBeNull();
    expect(subtotalDe({ cantidadSolicitada: 0, precioUnitario: 4950 })).toBeNull();
    expect(subtotalDe({ cantidadSolicitada: 1.5, precioUnitario: 4950 })).toBeNull();
  });

  it('suma unidades y total solo de las líneas completas', () => {
    expect(
      totalesDe([
        { cantidadSolicitada: 48, precioUnitario: 4950 },
        { cantidadSolicitada: 24, precioUnitario: 5300.5 },
        { cantidadSolicitada: 10, precioUnitario: null },
      ]),
    ).toEqual({ unidades: 72, total: 364812 });
  });

  it('RNS-OC-09: informa cuánto falta para el monto mínimo del proveedor', () => {
    expect(faltanteDelMinimo(118800, 150000)).toBe(31200);
    expect(faltanteDelMinimo(150000, 150000)).toBe(0);
    expect(faltanteDelMinimo(200000, 0)).toBe(0);
  });

  it('la nota de los totales estima las cuotas e indica si se alcanza el mínimo', () => {
    expect(notaDeTotales(364800, 3, 150000)).toBe(
      '3 cuotas estimadas de $121.600. Alcanza el mínimo de compra de $150.000.',
    );
    expect(notaDeTotales(50000, 1, 0)).toBe('Una cuota de $50.000.');
    expect(notaDeTotales(100000, null, 150000)).toBeNull();
    expect(notaDeTotales(0, 3, 0)).toBeNull();
  });

  it('describe el plan de cuotas copiado de la condición de pago', () => {
    expect(textoDelPlan({ cantidadCuotas: 3, diasPrimeraCuota: 30, diasEntreCuotas: 30 })).toBe(
      '3 cuotas, a 30, 60 y 90 días de la factura',
    );
    expect(textoDelPlan({ cantidadCuotas: 1, diasPrimeraCuota: 0, diasEntreCuotas: 0 })).toBe(
      '1 cuota, el día de la factura',
    );
  });

  it('nombra la variante con su producto y sus atributos', () => {
    expect(nombreVariante(linea())).toBe('Copa de vino · Ámbar · 350 ml');
    expect(nombreVariante(linea({ color: null, tamanio: null }))).toBe('Copa de vino');
  });

  it('calcula la entrega estimada sobre el día de Argentina', () => {
    expect(diaDeHoy(new Date('2026-12-13T02:30:00Z'))).toBe('2026-12-12');
    expect(sumarDias('2026-12-28', 7)).toBe('2027-01-04');
  });
});

describe('Acciones según el estado de la orden', () => {
  it('se cancela solo una orden enviada sin remitos ni facturas', () => {
    expect(accionesDe('ENVIADA')).toEqual({ cancelar: true, cerrarConFaltante: false });
    expect(accionesDe('ENVIADA', [linea()])).toEqual({ cancelar: true, cerrarConFaltante: false });
    expect(
      accionesDe('ENVIADA', [linea({ cantidadConsumida: 10, cantidadFacturada: 10 })]),
    ).toEqual({ cancelar: false, cerrarConFaltante: false });
  });

  it('RNS-OC-07: se cierra con faltante solo una orden parcialmente recibida', () => {
    expect(accionesDe('PARCIALMENTE_RECIBIDA')).toEqual({
      cancelar: false,
      cerrarConFaltante: true,
    });
    for (const estado of ['COMPLETADA', 'COMPLETADA_CON_FALTANTE', 'CANCELADA'] as const) {
      expect(accionesDe(estado)).toEqual({ cancelar: false, cerrarConFaltante: false });
    }
  });

  it('la ficha explica por qué la orden ya no puede cancelarse', () => {
    expect(situacionDe('ENVIADA', [linea()])).toContain(
      'Puede cancelarse mientras no tenga remitos ni facturas.',
    );
    expect(
      situacionDe('ENVIADA', [linea({ cantidadRecibida: 12, cantidadConsumida: 12 })]),
    ).toContain('Ya no puede cancelarse porque tiene un remito o una factura registrados.');
    expect(situacionDe('CANCELADA', [linea()])).toBe(
      'Orden cancelada. No admite remitos ni facturas.',
    );
  });
});

describe('Nombre de un registro al cierre de una oración', () => {
  it('agrega el punto final solo si el nombre no lo trae', () => {
    expect(cierreDeOracion('Cristalería del Sur S.A.')).toBe('Cristalería del Sur S.A.');
    expect(cierreDeOracion('Vidrios Norte')).toBe('Vidrios Norte.');
  });
});

describe('Stock de la variante de una línea', () => {
  it('marca la variante cuyo disponible más lo pendiente no alcanza el mínimo', () => {
    expect(stockDeVariante({ disponible: 4, pendiente: 6, stockMinimo: 12 })).toEqual({
      disponible: 4,
      pendiente: 6,
      stockMinimo: 12,
      bajo: true,
    });
    expect(stockDeVariante({ disponible: 4, pendiente: 8, stockMinimo: 12 })?.bajo).toBe(false);
    expect(stockDeVariante({ disponible: 12, pendiente: 0, stockMinimo: 12 })?.bajo).toBe(false);
  });

  it('un servicio no tiene stock', () => {
    expect(stockDeVariante({ disponible: null, pendiente: null, stockMinimo: null })).toBeNull();
  });
});
