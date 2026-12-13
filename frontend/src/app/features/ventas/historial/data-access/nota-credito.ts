import { AcreditacionDto, MotivoNota } from './models/ventas.dto';

export type LineaAcreditable = AcreditacionDto['lineas'][number];

/** Lo que se carga de una línea: las unidades que devuelve el cliente y, de ellas, las que vuelven al stock. */
export interface Devolucion {
  cantidad: number;
  /** `null` mientras no se indique: lo propone el motivo de la devolución. */
  alStock: number | null;
}

/** Importes de la nota en pesos, con el IVA por alícuota. */
export interface ImportesDeNota {
  productos: number;
  envio: number;
  total: number;
  iva: { alicuota: number; importe: number }[];
}

const centavos = (pesos: number) => Math.round(pesos * 100);
const ivaContenido = (importe: number, alicuota: number) =>
  Math.round((importe * alicuota) / (100 + alicuota));

/** Unidades que todavía pueden devolverse de una línea. */
export function porDevolver(linea: LineaAcreditable): number {
  return linea.cantidad - linea.devueltas;
}

/**
 * Importe de las unidades que se devuelven, con el mismo cálculo que la API: la proporción de lo que se pagó por la
 * línea, y lo que resta de ella cuando se completa.
 */
export function importeDevuelto(linea: LineaAcreditable, unidades: number): number {
  const total = centavos(linea.importe);
  const importe =
    unidades > 0 && linea.devueltas + unidades === linea.cantidad
      ? total - centavos(linea.importeAcreditado)
      : Math.round((total * unidades) / linea.cantidad);
  return importe / 100;
}

/** Las unidades defectuosas o dañadas no vuelven al stock, salvo que se indique lo contrario. */
export function alStockPropuesto(cantidad: number, motivo: MotivoNota | ''): number {
  return motivo === 'DEFECTO_FABRICACION' || motivo === 'DANADO_EN_ENVIO' ? 0 : cantidad;
}

/** Importes de una devolución. No superan el saldo: un ajuste anterior pudo acreditar una parte de los productos. */
export function importesDeDevolucion(
  acreditacion: AcreditacionDto,
  unidades: ReadonlyMap<number, number>,
  acreditaEnvio: boolean,
): ImportesDeNota {
  const partes = acreditacion.lineas
    .map((linea) => ({
      alicuota: linea.alicuotaIva,
      importe: centavos(importeDevuelto(linea, unidades.get(linea.lineaVentaId) ?? 0)),
    }))
    .filter((parte) => parte.importe > 0);
  const productos = partes.reduce((suma, parte) => suma + parte.importe, 0);
  const envio = acreditaEnvio ? centavos(acreditacion.envio.importe) : 0;
  if (envio > 0) partes.push({ alicuota: acreditacion.envio.alicuotaIva, importe: envio });

  const total = Math.min(productos + envio, centavos(acreditacion.saldo));
  if (total < productos + envio) {
    return {
      productos: productos / 100,
      envio: envio / 100,
      total: total / 100,
      iva: ivaEnProporcion(acreditacion, total),
    };
  }
  const iva = new Map<number, number>();
  for (const { alicuota, importe } of partes) {
    if (alicuota === 0) continue;
    iva.set(alicuota, (iva.get(alicuota) ?? 0) + ivaContenido(importe, alicuota));
  }
  return {
    productos: productos / 100,
    envio: envio / 100,
    total: total / 100,
    iva: [...iva].map(([alicuota, importe]) => ({ alicuota, importe: importe / 100 })),
  };
}

/** Importes de un descuento o ajuste: su IVA es proporcional al del comprobante original. */
export function importesDeAjuste(acreditacion: AcreditacionDto, importe: number): ImportesDeNota {
  return {
    productos: importe,
    envio: 0,
    total: importe,
    iva: ivaEnProporcion(acreditacion, centavos(importe)),
  };
}

/** El IVA de un importe que no corresponde a líneas, sin distinguir alícuotas salvo que el original tenga una sola. */
function ivaEnProporcion(
  { comprobante, lineas, envio }: AcreditacionDto,
  total: number,
): ImportesDeNota['iva'] {
  if (!comprobante || comprobante.importeIva === 0) return [];
  const alicuotas = new Set(lineas.map((l) => l.alicuotaIva).filter((a) => a > 0));
  if (envio.importe > 0 && envio.alicuotaIva > 0) alicuotas.add(envio.alicuotaIva);
  const importe = Math.round(
    (comprobante.importeIva * 100 * total) / centavos(comprobante.importeTotal),
  );
  return [{ alicuota: alicuotas.size === 1 ? [...alicuotas][0] : 0, importe: importe / 100 }];
}

/** Lo que la nota descuenta de cada cuota sin cobrar, en el orden de su vencimiento, y lo que se devuelve. */
export function aplicarACuotas(
  cuotas: AcreditacionDto['cuotasPendientes'],
  total: number,
): { descuentos: { numeroCuota: number; importe: number }[]; aDevolver: number } {
  let resto = centavos(total);
  const descuentos: { numeroCuota: number; importe: number }[] = [];
  for (const cuota of cuotas) {
    const importe = Math.min(resto, centavos(cuota.saldo));
    if (importe === 0) break;
    descuentos.push({ numeroCuota: cuota.numeroCuota, importe: importe / 100 });
    resto -= importe;
  }
  return { descuentos, aDevolver: resto / 100 };
}
