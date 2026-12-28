import { enCentavos } from '@core/compras/documento';
import { cantidad } from '@core/formatters/texto';
import { CompromisoFilaDto, MovimientoDto, VencimientosDto } from './models/compromiso.dto';

/** Situaciones por las que se filtra el listado, en el orden en que se ofrecen. */
export const SITUACIONES = [
  ['PENDIENTE', 'Pendiente'],
  ['POR_VENCER', 'Por vencer'],
  ['VENCIDO', 'Vencido'],
  ['EN_RECLAMO', 'En reclamo'],
  ['PAGADO', 'Pagado'],
] as const;

export const TEXTO_HECHO: Record<MovimientoDto['hecho'], string> = {
  GENERADO: 'Compromiso generado',
  RECLAMO_ABIERTO: 'Reclamo abierto',
  RECLAMO_RESUELTO: 'Reclamo resuelto',
  PAGADO: 'Pago registrado',
};

/** Importe con el interés a hoy. Un título pagado no tiene importe pendiente. */
export function totalAHoy(
  c: Pick<CompromisoFilaDto, 'estado' | 'montoPendiente' | 'interesMora'>,
): number {
  if (c.estado === 'PAGADO') return 0;
  return (enCentavos(c.montoPendiente) + enCentavos(c.interesMora)) / 100;
}

/** Lo que se paga con dinero: el total menos el saldo a favor aplicado. */
export function importeEnDinero(total: number, saldoAFavor: number): number {
  return (enCentavos(total) - enCentavos(saldoAFavor)) / 100;
}

/** Mayor saldo a favor que admite un pago: no supera el disponible ni el total. */
export function saldoAplicable(total: number, disponible: number): number {
  return Math.min(total, disponible);
}

/** Cuota de la agenda, con el día en el que se agrupa. */
export interface FilaAgenda {
  compromiso: CompromisoFilaDto;
  dia: VencimientosDto['dias'][number];
}

export function filasDeAgenda(vencimientos: VencimientosDto): FilaAgenda[] {
  return vencimientos.dias.flatMap((dia) =>
    dia.compromisos.map((compromiso) => ({ compromiso, dia })),
  );
}

/** «3 cuotas vencidas y 2 por vencer». */
export function textoDeVencidasYPorVencer(vencidos: number, porVencer: number): string {
  if (vencidos === 0 && porVencer === 0) return 'Sin cuotas vencidas ni por vencer';
  if (porVencer === 0) return cantidad(vencidos, 'cuota vencida', 'cuotas vencidas');
  if (vencidos === 0) return cantidad(porVencer, 'cuota por vencer', 'cuotas por vencer');
  return `${cantidad(vencidos, 'cuota vencida', 'cuotas vencidas')} y ${porVencer.toLocaleString('es-AR')} por vencer`;
}
