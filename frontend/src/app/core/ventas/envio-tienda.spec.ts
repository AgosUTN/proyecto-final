import {
  SeguimientoCompraTienda,
  avisoPendiente,
  entregaDeCompra,
  estadoEnTienda,
} from './envio-tienda';

const base: SeguimientoCompraTienda = {
  entrega: 'DESPACHADO',
  pedidoId: 1,
  operadorLogistico: 'ANDREANI',
  codigoSeguimiento: '360002487351',
  fechaDespacho: '2026-12-29T18:40:00.000Z',
  fechaListaParaRetirar: null,
  listaParaRetirarPor: null,
  fechaRetiro: null,
  retiroRegistradoPor: null,
  avisos: 'PENDIENTE',
  estadoEnTienda: null,
  codigoInformado: null,
  ultimoAviso: null,
  pendiente: { tipo: 'DESPACHADO', codigoSeguimiento: '360002487351', fechaUltimoIntento: null },
  motivo: null,
};

describe('Seguimiento de la entrega de una compra de la tienda', () => {
  it('describe el aviso pendiente, con su código y su motivo', () => {
    expect(avisoPendiente(base)).toBe(
      'Despacho con el código 360002487351. Se informa en la próxima sincronización.',
    );
    expect(avisoPendiente({ ...base, motivo: 'Tiendanube no respondió.' })).toBe(
      'Despacho con el código 360002487351. Tiendanube no respondió. Se reintenta automáticamente.',
    );
    expect(
      avisoPendiente({
        ...base,
        pendiente: { tipo: 'RETIRADO', codigoSeguimiento: null, fechaUltimoIntento: null },
      }),
    ).toBe('Retiro en el local. Se informa en la próxima sincronización.');
    expect(avisoPendiente({ ...base, pendiente: null })).toBeNull();
  });

  it('informa el estado en la tienda y el paso de la entrega con su operador', () => {
    expect(estadoEnTienda(base)).toBe('Sin empaquetar');
    expect(estadoEnTienda({ ...base, estadoEnTienda: 'DISPATCHED' })).toBe('Enviada');
    expect(entregaDeCompra(base)).toBe('Despachado · Andreani');
    expect(
      entregaDeCompra({ ...base, entrega: 'LISTA_PARA_RETIRAR', operadorLogistico: null }),
    ).toBe('Lista para retirar');
  });
});
