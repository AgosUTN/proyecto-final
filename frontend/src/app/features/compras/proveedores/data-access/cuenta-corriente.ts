import { FechaPipe } from '@core/formatters/fecha.pipe';
import { formatearArs } from '@core/formatters/ars.pipe';
import { cantidad } from '@core/formatters/texto';
import { Cifra } from '@shared/ui';
import {
  CuentaCorrienteDto,
  FacturaCuentaDto,
  MovimientoCuentaDto,
} from './models/cuenta-corriente.dto';

const fecha = new FechaPipe();

/** Cuota de una factura de la cuenta corriente, con la factura bajo la que se agrupa. */
export interface FilaCuota {
  factura: FacturaCuentaDto;
  compromiso: FacturaCuentaDto['compromisos'][number];
}

export function filasDeCuotas(facturas: readonly FacturaCuentaDto[]): FilaCuota[] {
  return facturas.flatMap((factura) =>
    factura.compromisos.map((compromiso) => ({ factura, compromiso })),
  );
}

export function cifrasDeCuenta(c: CuentaCorrienteDto): Cifra[] {
  const vencidos = c.cantidadComprobantesVencidos;
  return [
    {
      etiqueta: 'Saldo deudor',
      valor: formatearArs(c.saldoDeudor),
      nota:
        c.antiguedadDeudaDias > 0
          ? `Antigüedad de ${cantidad(c.antiguedadDeudaDias, 'día', 'días')}`
          : undefined,
    },
    { etiqueta: 'Saldo a favor', valor: formatearArs(c.saldoAFavor) },
    { etiqueta: 'Interés por mora a hoy', valor: formatearArs(c.interesAcumuladoMora) },
    {
      etiqueta: 'Comprobantes vencidos',
      valor: vencidos.toLocaleString('es-AR'),
      nota: vencidos > 0 ? 'Requieren atención' : 'Sin vencidos',
      tonoNota: vencidos > 0 ? 'error' : 'exito',
    },
  ];
}

/** Qué parte de un pago se cubrió con saldo a favor y cuánto fue interés. */
export function detalleDeMovimiento(m: MovimientoCuentaDto): string | null {
  const partes = [
    m.montoSaldoAFavor ? `${formatearArs(m.montoSaldoAFavor)} con saldo a favor` : null,
    m.montoInteresMora ? `${formatearArs(m.montoInteresMora)} de interés por mora` : null,
  ].filter((parte) => parte !== null);
  return partes.length ? `Incluye ${partes.join(' y ')}` : null;
}

export const fechaDeMovimiento = (m: MovimientoCuentaDto): string => fecha.transform(m.fecha);
