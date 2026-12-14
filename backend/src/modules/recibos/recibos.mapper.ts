import { centavosAMonto } from '../../shared/dinero';
import { numeroDeVenta } from '../ventas/numero-venta';
import { numeroDeRecibo, type Recibo } from './recibo.entity';
import type { ReciboFilaDto } from './recibos.dto';

/** Requiere `usuario` cargado. */
export const ReciboMapper = {
  fila: (r: Recibo): ReciboFilaDto => ({
    id: r.id,
    numero: numeroDeRecibo(r.id),
    fecha: r.fecha.toISOString(),
    ventaId: r.venta.id,
    venta: numeroDeVenta(r.venta.id),
    numeroCuota: r.numeroCuota,
    cantidadCuotas: r.cantidadCuotas,
    fechaVencimiento: r.fechaVencimiento,
    saldoAnterior: centavosAMonto(r.saldoAnterior),
    importe: centavosAMonto(r.importe),
    medioPago: r.medioPago,
    referencia: r.referencia ?? null,
    usuario: r.usuario.nombreUsuario,
    fechaAnulacion: r.fechaAnulacion?.toISOString() ?? null,
  }),
};
