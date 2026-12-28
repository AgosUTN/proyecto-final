import { NOMBRE_CANAL } from '@core/estados/nombres';
import { formatearArs } from '@core/formatters/ars.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { FuenteReferencia } from '@shared/ui';
import { DevolucionesApi } from './devoluciones.api';
import { VentaDevolvibleDto } from './models/devoluciones.dto';

const fecha = new FechaPipe();

/** «V-00412 · Regalería del Litoral S.R.L.»: el número y, si lo tiene, el cliente de la venta. */
export function nombreVenta(v: Pick<VentaDevolvibleDto, 'numero' | 'cliente'>): string {
  return v.cliente ? `${v.numero} · ${v.cliente}` : v.numero;
}

/**
 * Ventas entregadas o con una devolución parcial (RNS-DEV-11), para elegir la venta de una solicitud con el selector
 * de referencia: busca por número de venta o por cliente.
 */
export function fuenteVentas(api: DevolucionesApi): FuenteReferencia<VentaDevolvibleDto> {
  return {
    nombre: { singular: 'venta', plural: 'ventas', femenino: true },
    clave: (v) => v.id,
    etiqueta: nombreVenta,
    codigo: (v) => `${fecha.transform(v.fechaVenta)} · ${formatearArs(v.totalNeto)}`,
    columnas: [
      { clave: 'numero', encabezado: 'Venta', principal: true, valor: (v) => v.numero },
      { clave: 'fechaVenta', encabezado: 'Fecha', valor: (v) => fecha.transform(v.fechaVenta) },
      {
        clave: 'canal',
        encabezado: 'Canal',
        secundaria: true,
        valor: (v) => NOMBRE_CANAL[v.canal],
      },
      { clave: 'cliente', encabezado: 'Cliente', valor: (v) => v.cliente ?? 'Consumidor final' },
      {
        clave: 'totalNeto',
        encabezado: 'Total',
        alinear: 'fin',
        valor: (v) => formatearArs(v.totalNeto),
      },
    ],
    buscar: (consulta) => api.buscarVentas(consulta),
    paginada: true,
    descripcion:
      'Ventas entregadas o con una devolución parcial, de la más reciente a la más antigua.',
  };
}
