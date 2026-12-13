import { em } from '../../shared/db/orm';
import {
  ComprobanteProveedor,
  EstadoComprobanteProveedor,
  TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';

/**
 * Saldo a favor disponible del proveedor, en centavos (decisiones de implementación, CUENTA_CORRIENTE_PROVEEDOR): la
 * suma de sus notas de crédito no anuladas. Se calcula y no se guarda.
 */
export async function saldoAFavorDisponible(proveedorId: number): Promise<number> {
  const notas = await em().find(ComprobanteProveedor, {
    proveedor: proveedorId,
    tipo: TipoComprobanteProveedor.NOTA_CREDITO,
    estado: { $ne: EstadoComprobanteProveedor.ANULADO },
  });
  return notas.reduce((total, nota) => total + nota.importeTotal, 0);
}
