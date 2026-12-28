import { CanalVenta } from '@core/estados/nombres';
import {
  LineaTicket,
  atributosDe,
  descuentoIndicadoDe,
  precioPuntualDe,
} from '@core/ventas/ticket';
import { VarianteDto, VentaDetalleDto, VentaEdicionDto } from './models/ventas.dto';

type MotivoNoEditable = NonNullable<VentaDetalleDto['edicion']['motivo']>;

/** Por qué la venta no se edita, en el detalle de la venta y en la pantalla de edición. */
export const TEXTO_NO_EDITABLE: Record<MotivoNoEditable, string> = {
  FACTURADA: 'La venta está facturada y se corrige con una nota de crédito.',
  FACTURA_PENDIENTE:
    'La venta tiene una factura pendiente de autorización. Para editarla, anular antes la factura.',
  CANCELADA: 'La venta está cancelada y no admite modificaciones.',
  CON_DEVOLUCIONES: 'La venta tiene devoluciones y no admite modificaciones.',
  DEVOLUCION_EN_CURSO:
    'La venta tiene una devolución en curso y no admite modificaciones hasta que se resuelva.',
  CON_NOTA_DE_CREDITO: 'La venta tiene una nota de crédito y no admite modificaciones.',
  PEDIDO_DESPACHADO: 'El pedido de la venta ya se despachó y la venta no admite modificaciones.',
  PEDIDO_ENTREGADO: 'El pedido de la venta ya se entregó y la venta no admite modificaciones.',
  COBRO_EN_PROCESO:
    'La venta tiene un cobro en proceso. Para editarla, confirmar antes su resultado.',
  PLAZO_VENCIDO: 'Venció el plazo de 72 horas para editar la venta.',
};

/** Forma de nombrar la venta de cada canal al comienzo de una oración. */
export const VENTA_DE_CANAL: Record<CanalVenta, string> = {
  MOSTRADOR: 'Venta en mostrador',
  REDES_SOCIALES: 'Venta por redes sociales',
  ECOMMERCE_PROPIO: 'Venta de la tienda online',
  MERCADO_LIBRE: 'Venta de Mercado Libre',
  VENTA_MANUAL_MAYORISTA: 'Venta mayorista',
};

/**
 * Líneas de la venta para editarlas, con lo que tienen registrado y el stock actual de cada variante. La línea que una
 * edición anterior quitó no se edita.
 */
export function lineasParaEditar(
  venta: VentaDetalleDto,
  stock: readonly VarianteDto[],
): LineaTicket[] {
  const porVariante = new Map(stock.map((variante) => [variante.varianteId, variante]));
  return venta.lineas.map((linea) => {
    const variante = porVariante.get(linea.varianteId);
    return {
      varianteId: linea.varianteId,
      producto: linea.producto,
      codigoSku: linea.codigoSku,
      atributos: atributosDe(linea),
      disponible: variante?.disponible ?? 0,
      pendientePago: pendienteDeOtras(venta, linea.cantidad, variante?.pendientePago ?? 0),
      precioLista: variante?.precioVigente ?? linea.precioUnitarioVendido,
      precioUnitario: linea.precioUnitarioVendido,
      cantidad: linea.cantidad,
      descuento: linea.descuentoAplicado,
      promocion: null,
      descuentoIndicado: true,
      registrada: {
        cantidad: linea.cantidad,
        precioUnitario: linea.precioUnitarioVendido,
        descuento: linea.descuentoAplicado,
      },
    };
  });
}

/** Unidades pendientes de pago en las demás ventas: las de una venta pendiente no se cuentan a sí misma. */
function pendienteDeOtras(venta: VentaDetalleDto, cantidad: number, pendientes: number): number {
  return venta.estado === 'PENDIENTE' ? Math.max(0, pendientes - cantidad) : pendientes;
}

/**
 * Stock con el que cuenta una línea: el disponible y, en una venta cobrada, las unidades que la línea ya descontó. La
 * API lo controla de nuevo al guardar.
 */
export function disponibleParaLinea(linea: LineaTicket, cobrada: boolean): number {
  return linea.disponible + (cobrada ? (linea.registrada?.cantidad ?? 0) : 0);
}

/**
 * Líneas que se envían a la API. La que ya estaba registrada va siempre con su precio y su descuento; en la nueva, como
 * al registrar una venta, solo viajan los que se indicaron.
 */
export function lineasDeEdicion(lineas: readonly LineaTicket[]): VentaEdicionDto['lineas'] {
  return lineas.map((linea) => ({
    varianteId: linea.varianteId,
    cantidad: linea.cantidad,
    precioUnitario: linea.registrada ? linea.precioUnitario : precioPuntualDe(linea),
    descuentoAplicado: linea.registrada ? linea.descuento : descuentoIndicadoDe(linea),
  }));
}
