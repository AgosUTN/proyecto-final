import {
  DatosItem,
  ITEM_SIN_ORDEN,
  LineaCargada,
  agruparItems,
  errorDeRemito,
  opcionesDeResolucion,
  resumenDe,
  itemsDeFacturas,
  sobranteNoAdmitido,
  superaTolerancia,
  textoDeIncidencia,
  textoDeTolerancia,
  textoParaResolver,
} from './recepcion';

function linea(cambios: Partial<LineaCargada> = {}): LineaCargada {
  return {
    item: 1,
    cantidadRemito: 48,
    cantidadRecibida: 48,
    estadoProducto: 'CONFORME',
    ...cambios,
  };
}

/** Ítem de una línea de orden que espera 48 unidades y admite hasta 50. */
const EN_ORDEN: DatosItem = {
  ...ITEM_SIN_ORDEN,
  ordenId: 77,
  lineaOrdenId: 1,
  pendiente: 48,
  maximo: 50,
  toleranciaPorcentaje: 5,
};

describe('Ítems del remito', () => {
  it('RNS-REC-08: reúne los estados de una variante y toma la conforme como línea principal', () => {
    const [item] = agruparItems([
      linea({ cantidadRemito: 0, cantidadRecibida: 2, estadoProducto: 'DANADO' }),
      linea({ cantidadRecibida: 45 }),
    ]);
    expect(item.principal.estadoProducto).toBe('CONFORME');
    expect(item).toMatchObject({
      completo: true,
      remito: 48,
      recibida: 47,
      faltante: 1,
      sobrante: 0,
      consumo: 48,
    });
  });

  it('un sobrante consume de la orden lo recibido, no lo que dice el remito', () => {
    const [item] = agruparItems([linea({ cantidadRecibida: 50 })]);
    expect(item).toMatchObject({ faltante: 0, sobrante: 2, consumo: 50 });
  });

  it('con una cantidad sin completar, el ítem no está completo', () => {
    expect(agruparItems([linea({ cantidadRecibida: null })])[0].completo).toBe(false);
  });
});

describe('Tolerancia de cantidad', () => {
  it('compara la cantidad del remito con el máximo de la línea de orden', () => {
    expect(superaTolerancia({ remito: 50 }, EN_ORDEN, true)).toBe(false);
    expect(superaTolerancia({ remito: 51 }, EN_ORDEN, true)).toBe(true);
    expect(textoDeTolerancia(EN_ORDEN)).toBe(
      'Supera la tolerancia de cantidad: la orden admite hasta 50 (5 %)',
    );
  });

  it('RNS-REC-04: una variante que no figura en las órdenes la supera con cualquier cantidad', () => {
    expect(superaTolerancia({ remito: 1 }, ITEM_SIN_ORDEN, true)).toBe(true);
    expect(textoDeTolerancia(ITEM_SIN_ORDEN)).toContain('la variante no figura en las órdenes');
  });

  it('no se controla en una recepción sin órdenes', () => {
    expect(superaTolerancia({ remito: 500 }, ITEM_SIN_ORDEN, false)).toBe(false);
  });

  it('admite un sobrante hasta el máximo de la orden y nunca sin línea de orden', () => {
    expect(sobranteNoAdmitido({ sobrante: 2, recibida: 50 }, EN_ORDEN)).toBe(false);
    expect(sobranteNoAdmitido({ sobrante: 3, recibida: 51 }, EN_ORDEN)).toBe(true);
    expect(sobranteNoAdmitido({ sobrante: 1, recibida: 2 }, ITEM_SIN_ORDEN)).toBe(true);
    expect(sobranteNoAdmitido({ sobrante: 0, recibida: 5 }, ITEM_SIN_ORDEN)).toBe(false);
  });
});

describe('Resumen de la recepción', () => {
  it('separa lo que entra al stock de lo que queda para resolver', () => {
    const resumen = resumenDe(
      agruparItems([
        linea({ cantidadRecibida: 45 }),
        linea({ cantidadRemito: 0, cantidadRecibida: 2, estadoProducto: 'DANADO' }),
        linea({ item: 2, cantidadRemito: 24, cantidadRecibida: 24 }),
        linea({
          item: 3,
          cantidadRemito: 1,
          cantidadRecibida: 1,
          estadoProducto: 'INCORRECTO',
        }),
      ]),
    );
    expect(resumen).toEqual({ entran: 69, danadas: 2, incorrectas: 1, faltantes: 1, remito: 73 });
    expect(textoParaResolver(resumen)).toBe('2 dañadas; 1 incorrecta; 1 faltante según el remito');
  });

  it('sin diferencias no informa nada para resolver', () => {
    expect(textoParaResolver(resumenDe(agruparItems([linea()])))).toBeNull();
  });

  it('nombra las unidades que deja para resolver cada línea', () => {
    expect(
      textoDeIncidencia({ estadoProducto: 'CONFORME', cantidadRecibida: 45, faltante: 3 }),
    ).toBe('3 faltantes');
    expect(textoDeIncidencia({ estadoProducto: 'DANADO', cantidadRecibida: 2, faltante: 1 })).toBe(
      '2 dañadas; 1 faltante',
    );
  });
});

describe('Resoluciones de una incidencia', () => {
  const orden = {
    id: 77,
    numeroOrden: 'OC-2026-0014',
    estado: 'PARCIALMENTE_RECIBIDA' as const,
    cerrable: true,
  };

  it('ofrece solo las que admite la línea, con su efecto', () => {
    const opciones = opcionesDeResolucion({
      resolucionesPermitidas: ['ACEPTADO', 'ESPERAR_REPOSICION'],
      noConformes: 2,
      orden,
    });
    expect(opciones.map((o) => o.etiqueta)).toEqual([
      'Aceptar las unidades',
      'Esperar la reposición',
    ]);
    expect(opciones[0].efecto).toContain('ingresan al stock');
    expect(opciones[1].efecto).toContain('la orden vuelve a admitirlas en otro remito');
  });

  it('aceptar un faltante acepta la diferencia con el remito y no ingresa unidades', () => {
    const [aceptar] = opcionesDeResolucion({
      resolucionesPermitidas: ['ACEPTADO'],
      noConformes: 0,
      orden,
    });
    expect(aceptar.etiqueta).toBe('Aceptar la diferencia');
    expect(aceptar.efecto).toContain('No ingresan unidades al stock');
  });
});

describe('Remito escaneado', () => {
  it('admite PDF e imágenes de hasta 10 MB', () => {
    expect(errorDeRemito({ type: 'application/pdf', size: 1024 })).toBeNull();
    expect(errorDeRemito({ type: 'image/png', size: 10 * 1024 * 1024 })).toBeNull();
    expect(errorDeRemito({ type: 'text/plain', size: 10 })).toContain('PDF o una imagen');
    expect(errorDeRemito({ type: 'application/pdf', size: 10 * 1024 * 1024 + 1 })).toContain(
      '10 MB',
    );
  });
});

describe('Ítems de las facturas que llegaron antes que el remito', () => {
  const linea = (cambios: object) => ({
    lineaFacturaId: 1,
    lineaOrdenId: 1 as number | null,
    varianteId: 10,
    codigoSku: 'CRI-077',
    productoId: 1,
    producto: 'Copa de vino',
    color: null,
    material: null,
    tamanio: null,
    cantidadFacturada: 30,
    pendiente: 30,
    porConsumir: 5,
    ...cambios,
  });

  it('suma lo pendiente de un ítem que está en dos facturas y cuenta una vez lo que admite la orden', () => {
    const items = itemsDeFacturas([
      { ordenId: 77, lineas: [linea({})] },
      { ordenId: 77, lineas: [linea({ lineaFacturaId: 2, pendiente: 10 })] },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ ordenId: 77, lineaOrdenId: 1, pendiente: 40, maximo: 45 });
  });

  it('agrupa por variante una línea de factura que no figura en la orden', () => {
    const items = itemsDeFacturas([
      {
        ordenId: 77,
        lineas: [linea({}), linea({ lineaOrdenId: null, varianteId: 20, porConsumir: 0 })],
      },
    ]);
    expect(items.map((i) => i.lineaOrdenId)).toEqual([1, null]);
    expect(items[1]).toMatchObject({ pendiente: 30, maximo: 30, toleranciaPorcentaje: 0 });
  });
});
