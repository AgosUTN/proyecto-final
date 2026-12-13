import { centavosAMonto } from '../../shared/dinero';
import { mapearDireccion } from '../../shared/direccion';
import { diaEnArgentina } from '../../shared/fecha';
import { EstadoLineaVenta, type LineaVenta } from '../ventas/linea-venta.entity';
import { numeroDeVenta } from '../ventas/numero-venta';
import type { Bulto } from './bulto.entity';
import { EstadoPedido, type Pedido } from './pedido.entity';
import type { BultoPropuestoDto, PedidoDetalleDto, PedidoFilaDto } from './pedidos.dto';

/** Estados en los que el pedido ya no espera la entrega. */
const CERRADOS: readonly EstadoPedido[] = [EstadoPedido.ENTREGADO, EstadoPedido.CANCELADO];

/** Líneas de la venta que viajan en el pedido: las vigentes. */
export function lineasDelPedido(p: Pedido): LineaVenta[] {
  return p.venta.lineas.getItems().filter((linea) => linea.estado === EstadoLineaVenta.VIGENTE);
}

function bulto(b: Bulto) {
  return {
    id: b.id,
    pesoKg: b.pesoKg,
    largoCm: b.largoCm,
    anchoCm: b.anchoCm,
    altoCm: b.altoCm,
    valorDeclarado: centavosAMonto(b.valorDeclarado),
    codigoSeguimiento: b.codigoSeguimiento ?? null,
    etiquetaUrl: b.etiquetaUrl ?? null,
  };
}

export const PedidoMapper = {
  fila: (p: Pedido, hoy: string = diaEnArgentina()): PedidoFilaDto => ({
    id: p.id,
    ventaId: p.venta.id,
    venta: numeroDeVenta(p.venta.id),
    canal: p.venta.canal.nombre,
    fechaVenta: p.venta.fechaCreacion.toISOString(),
    nombreDestinatario: p.nombreDestinatario,
    localidad: p.direccionDestino.localidad,
    provincia: p.direccionDestino.provincia,
    estado: p.estado,
    fechaEntregaEstimada: p.fechaEntregaEstimada,
    demorado: !CERRADOS.includes(p.estado) && p.fechaEntregaEstimada < hoy,
    operadorLogistico: p.operadorLogistico ?? null,
    bultos: p.bultos.count(),
    unidades: lineasDelPedido(p).reduce((suma, linea) => suma + linea.cantidad, 0),
  }),

  detalle: (p: Pedido): PedidoDetalleDto => {
    const lineas = lineasDelPedido(p);
    return {
      ...PedidoMapper.fila(p),
      estadoVenta: p.venta.estado,
      direccionDestino: mapearDireccion(p.direccionDestino),
      telefonoContacto: p.telefonoContacto ?? null,
      emailDestinatario: p.emailDestinatario ?? null,
      tipoDocumento: p.tipoDocumento ?? null,
      numeroDocumento: p.numeroDocumento ?? null,
      observaciones: p.observaciones ?? null,
      codigoSeguimiento: p.codigoSeguimiento ?? null,
      costoEnvioOperador: p.costoEnvioOperador == null ? null : centavosAMonto(p.costoEnvioOperador),
      totalEnvio: centavosAMonto(p.venta.totalEnvio),
      fechaFinPreparacion: p.fechaFinPreparacion?.toISOString() ?? null,
      fechaDespacho: p.fechaDespacho?.toISOString() ?? null,
      fechaEntrega: p.fechaEntrega?.toISOString() ?? null,
      preparadoPor: p.preparadoPor?.nombreUsuario ?? null,
      valorLineas: centavosAMonto(lineas.reduce((suma, linea) => suma + linea.subtotal, 0)),
      lineas: lineas.map((l) => ({
        varianteId: l.variante.id,
        producto: l.variante.producto.nombre,
        codigoSku: l.variante.codigoSku,
        color: l.variante.color ?? null,
        material: l.variante.material ?? null,
        tamanio: l.variante.tamanio ?? null,
        cantidad: l.cantidad,
        subtotal: centavosAMonto(l.subtotal),
      })),
      detalleBultos: p.bultos.getItems().map(bulto),
    };
  },

  bultoPropuesto: (propuesta: {
    pesoKg: number | null;
    largoCm: number | null;
    anchoCm: number | null;
    altoCm: number | null;
    valorDeclarado: number;
  }): BultoPropuestoDto => ({ ...propuesta, valorDeclarado: centavosAMonto(propuesta.valorDeclarado) }),
};
