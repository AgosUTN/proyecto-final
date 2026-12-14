import { em } from '../../shared/db/orm';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { montoACentavos } from '../../shared/dinero';
import { diaEnArgentina } from '../../shared/fecha';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { saldoAFavorDisponible } from '../comprobantes-proveedor/comprobantes-proveedor.saldo';
import { MetodoPagoProveedor } from '../proveedores/proveedor.entity';
import { metodosDe } from '../proveedores/proveedores.metodos';
import { Usuario } from '../usuarios/usuario.entity';
import { EstadoCompromisoPago, type CompromisoPago } from './compromiso-pago.entity';
import { diasDeAtraso, interesPorMora } from './compromisos-pago.cuotas';
import { ERRORES } from './compromisos-pago.errors';
import type { PagoAltaDto } from './compromisos-pago.schemas';
import { PagoProveedor } from './pago-proveedor.entity';

/** Lo que hay que pagar por un compromiso en un día. Importes en centavos. */
export interface MoraDeCompromiso {
  fecha: string;
  diasAtraso: number;
  interes: number;
  total: number;
}

/** Interés y total de un compromiso si se paga ese día (decisiones de implementación, PAGO_PROVEEDOR). */
export function moraAl(compromiso: CompromisoPago, fecha: string): MoraDeCompromiso {
  const interes = interesPorMora(compromiso, fecha);
  return {
    fecha,
    diasAtraso: diasDeAtraso(compromiso.fechaVencimiento, fecha),
    interes,
    total: compromiso.montoTotal + interes,
  };
}

/** Día del pago: no es futuro ni anterior a la emisión de la factura. Requiere `factura` cargada. */
export function controlarFechaDePago(compromiso: CompromisoPago, fecha: string, campo: string): void {
  if (fecha > diaEnArgentina()) throw new ApiError(ERRORES.FECHA_FUTURA, { campo });
  if (fecha < compromiso.factura.fechaEmision) throw new ApiError(ERRORES.FECHA_ANTERIOR, { campo });
}

/**
 * Método y datos de la parte pagada con dinero. Sin dinero quedan vacíos; con dinero, el método es uno de los que acepta
 * el proveedor, el comprobante es obligatorio y la cuenta bancaria lo es en las transferencias.
 */
function medioDePago(compromiso: CompromisoPago, dto: PagoAltaDto, montoPagado: number) {
  if (montoPagado === 0) return { metodoPago: null, numeroComprobante: null, numeroCuentaBancaria: null };
  const esTransferencia = dto.metodoPago === MetodoPagoProveedor.TRANSFERENCIA;
  const faltantes = [
    ...(dto.metodoPago ? [] : ['metodoPago']),
    ...(dto.numeroComprobante ? [] : ['numeroComprobante']),
    ...(esTransferencia && !dto.numeroCuentaBancaria ? ['numeroCuentaBancaria'] : []),
  ];
  if (faltantes.length > 0) {
    throw new ApiError(ERRORES_GENERALES.VALIDACION, {
      campos: Object.fromEntries(faltantes.map((campo) => [campo, 'REQUERIDO'])),
    });
  }
  if (!metodosDe(compromiso.factura.proveedor.metodosPago).includes(dto.metodoPago!)) {
    throw new ApiError(ERRORES.METODO_NO_ACEPTADO, { campo: 'metodoPago' });
  }
  return {
    metodoPago: dto.metodoPago,
    numeroComprobante: dto.numeroComprobante,
    numeroCuentaBancaria: esTransferencia ? dto.numeroCuentaBancaria : null,
  };
}

/**
 * Registra el pago de un compromiso, que pasa a PAGADO. Dentro de una transacción y con el proveedor bloqueado: dos pagos
 * simultáneos no usan el mismo saldo a favor. Requiere `factura.proveedor` cargados.
 */
export async function registrarPago(compromiso: CompromisoPago, dto: PagoAltaDto): Promise<void> {
  if (compromiso.estado === EstadoCompromisoPago.PAGADO) throw new ApiError(ERRORES.YA_PAGADO);
  if (compromiso.estado === EstadoCompromisoPago.EN_RECLAMO) throw new ApiError(ERRORES.EN_RECLAMO);
  const fechaPago = dto.fechaPago ?? diaEnArgentina();
  controlarFechaDePago(compromiso, fechaPago, 'fechaPago');

  const { interes, total } = moraAl(compromiso, fechaPago);
  const montoSaldoAFavor = montoACentavos(dto.montoSaldoAFavor);
  if (montoSaldoAFavor > total) throw new ApiError(ERRORES.SALDO_EXCEDIDO, { campo: 'montoSaldoAFavor' });
  if (montoSaldoAFavor > 0 && montoSaldoAFavor > (await saldoAFavorDisponible(compromiso.factura.proveedor.id))) {
    throw new ApiError(ERRORES.SALDO_INSUFICIENTE, { campo: 'montoSaldoAFavor' });
  }
  const montoPagado = total - montoSaldoAFavor;

  em().create(PagoProveedor, {
    compromiso,
    montoPagado,
    montoSaldoAFavor,
    montoInteresMora: interes,
    fechaPago,
    ...medioDePago(compromiso, dto, montoPagado),
    observaciones: dto.observaciones,
    usuarioRegistro: em().getReference(Usuario, contextoSesion.usuarioId()!),
  });
  compromiso.estado = EstadoCompromisoPago.PAGADO;
}
