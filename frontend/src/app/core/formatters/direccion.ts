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

/**
 * Localidad y provincia: «Rosario, Santa Fe». La provincia se omite cuando la localidad ya la nombra («Ciudad
 * Autónoma de Buenos Aires»).
 */
export function localidadYProvincia(localidad: string, provincia: Provincia): string {
  const nombre = NOMBRE_PROVINCIA[provincia];
  return localidad.trim().toLocaleLowerCase('es') === nombre.toLocaleLowerCase('es')
    ? localidad
    : `${localidad}, ${nombre}`;
}

/** Código postal, localidad y provincia en una línea: «2000 Rosario, Santa Fe». */
export function localidadDe(direccion: DatosDireccion): string {
  return `${direccion.codigoPostal} ${localidadYProvincia(direccion.localidad, direccion.provincia)}`;
}
