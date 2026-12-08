import { NOMBRE_PROVINCIA, Provincia } from '@core/estados/nombres';

/** Dirección como la envía y la devuelve la API (contrato: `Direccion`). */
export interface DatosDireccion {
  calle: string;
  numero: string;
  piso?: string | null;
  departamento?: string | null;
  codigoPostal: string;
  localidad: string;
  provincia: Provincia;
}

/** Calle, número, piso y departamento en una línea: «San Martín 1450, piso 3, departamento B». */
export function domicilioDe(direccion: DatosDireccion): string {
  const partes = [`${direccion.calle} ${direccion.numero}`];
  if (direccion.piso) partes.push(`piso ${direccion.piso}`);
  if (direccion.departamento) partes.push(`departamento ${direccion.departamento}`);
  return partes.join(', ');
}

/** Código postal, localidad y provincia en una línea: «2000 Rosario, Santa Fe». */
export function localidadDe(direccion: DatosDireccion): string {
  return `${direccion.codigoPostal} ${direccion.localidad}, ${NOMBRE_PROVINCIA[direccion.provincia]}`;
}
