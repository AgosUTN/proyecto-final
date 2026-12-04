import { DireccionDto } from './models/cliente-mayorista-detalle.dto';

export type Provincia = DireccionDto['provincia'];

/** Nombres de las jurisdicciones, en el orden en que se ofrecen en el filtro y en el formulario. */
export const TEXTOS_PROVINCIA: Record<Provincia, string> = {
  BUENOS_AIRES: 'Buenos Aires',
  CIUDAD_AUTONOMA_DE_BUENOS_AIRES: 'Ciudad Autónoma de Buenos Aires',
  CATAMARCA: 'Catamarca',
  CHACO: 'Chaco',
  CHUBUT: 'Chubut',
  CORDOBA: 'Córdoba',
  CORRIENTES: 'Corrientes',
  ENTRE_RIOS: 'Entre Ríos',
  FORMOSA: 'Formosa',
  JUJUY: 'Jujuy',
  LA_PAMPA: 'La Pampa',
  LA_RIOJA: 'La Rioja',
  MENDOZA: 'Mendoza',
  MISIONES: 'Misiones',
  NEUQUEN: 'Neuquén',
  RIO_NEGRO: 'Río Negro',
  SALTA: 'Salta',
  SAN_JUAN: 'San Juan',
  SAN_LUIS: 'San Luis',
  SANTA_CRUZ: 'Santa Cruz',
  SANTA_FE: 'Santa Fe',
  SANTIAGO_DEL_ESTERO: 'Santiago del Estero',
  TIERRA_DEL_FUEGO: 'Tierra del Fuego, Antártida e Islas del Atlántico Sur',
  TUCUMAN: 'Tucumán',
};

export const OPCIONES_PROVINCIA = Object.entries(TEXTOS_PROVINCIA) as [Provincia, string][];

/** Plazo de pago: cero indica pago de contado (decisiones de implementación, CLIENTE_MAYORISTA). */
export function textoDePlazoPago(dias: number): string {
  if (dias === 0) return 'Contado';
  return dias === 1 ? '1 día' : `${dias} días`;
}

/** Localidad y provincia en una línea: «Rosario, Santa Fe». */
export function textoDeLocalidad(localidad: string, provincia: Provincia): string {
  return `${localidad}, ${TEXTOS_PROVINCIA[provincia]}`;
}
