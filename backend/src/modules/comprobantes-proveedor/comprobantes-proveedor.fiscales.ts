import { em } from '../../shared/db/orm';
import { MONTO_MAXIMO, montoACentavos } from '../../shared/dinero';
import { diaEnArgentina } from '../../shared/fecha';
import { ApiError } from '../../shared/http/api-error';
import type { Proveedor } from '../proveedores/proveedor.entity';
import {
  ComprobanteProveedor,
  type LetraComprobanteProveedor,
  type TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';
import { ERRORES } from './comprobantes-proveedor.errors';
import type { FacturaAltaDto } from './comprobantes-proveedor.schemas';

/**
 * Datos fiscales que se copian del comprobante recibido (decisiones de implementación, COMPROBANTE_PROVEEDOR). Los
 * controles son los mismos para la factura y la nota de crédito.
 */

type DatosFiscalesDto = Pick<
  FacturaAltaDto,
  | 'puntoVenta'
  | 'numero'
  | 'fechaEmision'
  | 'cae'
  | 'fechaVencimientoCae'
  | 'importeNeto'
  | 'importeIva'
  | 'importeExento'
  | 'importePercepciones'
  | 'importeTotal'
>;

const CENTAVOS_MAXIMOS = montoACentavos(MONTO_MAXIMO);

/** Subtotal de una línea en centavos. `indice` ubica la línea en el cuerpo para el error. */
export function subtotalDe(cantidad: number, precioUnitario: number, indice: number): number {
  const subtotal = cantidad * precioUnitario;
  if (subtotal > CENTAVOS_MAXIMOS) {
    throw new ApiError(ERRORES.MONTO_EXCEDIDO, { campo: `lineas.${indice}.precioUnitario` });
  }
  return subtotal;
}

/**
 * Controla la fecha, la unicidad y las sumas del comprobante, y devuelve sus datos listos para guardar, con los importes
 * en centavos. El sistema no calcula el IVA: solo controla que los importes copiados cierren entre sí y con las líneas.
 * La unicidad cuenta también los comprobantes anulados.
 */
export async function datosFiscales(
  dto: DatosFiscalesDto,
  identificacion: { proveedor: Proveedor; tipo: TipoComprobanteProveedor; letra: LetraComprobanteProveedor },
  subtotales: readonly number[],
) {
  if (dto.fechaEmision > diaEnArgentina()) throw new ApiError(ERRORES.FECHA_FUTURA, { campo: 'fechaEmision' });
  const { puntoVenta, numero } = dto;
  if ((await em().count(ComprobanteProveedor, { ...identificacion, puntoVenta, numero })) > 0) {
    throw new ApiError(ERRORES.REPETIDO, { campo: 'numero' });
  }

  const importes = {
    importeNeto: montoACentavos(dto.importeNeto),
    importeIva: montoACentavos(dto.importeIva),
    importeExento: montoACentavos(dto.importeExento),
    importePercepciones: montoACentavos(dto.importePercepciones),
    importeTotal: montoACentavos(dto.importeTotal),
  };
  const suma = importes.importeNeto + importes.importeIva + importes.importeExento + importes.importePercepciones;
  if (suma !== importes.importeTotal) throw new ApiError(ERRORES.TOTAL_NO_COINCIDE, { campo: 'importeTotal' });
  const deLineas = subtotales.reduce((total, subtotal) => total + subtotal, 0);
  if (deLineas !== importes.importeNeto + importes.importeExento) {
    throw new ApiError(ERRORES.LINEAS_NO_COINCIDEN, { campo: 'importeNeto' });
  }

  return {
    ...identificacion,
    puntoVenta,
    numero,
    fechaEmision: dto.fechaEmision,
    cae: dto.cae,
    fechaVencimientoCae: dto.fechaVencimientoCae,
    ...importes,
    archivo: null,
  };
}
