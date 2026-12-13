import { CondicionIva } from '../../shared/condicion-iva';
import { TipoDocumento } from '../../shared/tipo-documento';
import { NombreMedioPago } from '../medios-pago/medio-pago.entity';

/** Nombres con los que se escriben los datos de una venta en sus comprobantes y en su historial de cambios. */
export const CONDICION: Record<CondicionIva, string> = {
  [CondicionIva.RESPONSABLE_INSCRIPTO]: 'Responsable inscripto',
  [CondicionIva.MONOTRIBUTISTA]: 'Monotributista',
  [CondicionIva.CONSUMIDOR_FINAL]: 'Consumidor final',
  [CondicionIva.EXENTO]: 'Exento',
  [CondicionIva.NO_RESPONSABLE]: 'No responsable',
};

export const MEDIO: Record<NombreMedioPago, string> = {
  [NombreMedioPago.EFECTIVO]: 'Efectivo',
  [NombreMedioPago.DEBITO]: 'Tarjeta de débito',
  [NombreMedioPago.CREDITO]: 'Tarjeta de crédito',
  [NombreMedioPago.TRANSFERENCIA]: 'Transferencia',
};

export const DOCUMENTO: Record<TipoDocumento, string> = {
  [TipoDocumento.DNI]: 'DNI',
  [TipoDocumento.CUIL]: 'CUIL',
  [TipoDocumento.CDI]: 'CDI',
  [TipoDocumento.PASAPORTE]: 'Pasaporte',
};
