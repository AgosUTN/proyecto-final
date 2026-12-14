import { Embeddable, Enum, Property } from '@mikro-orm/decorators/legacy';
import { z } from 'zod';

/**
 * Tipo de dato `Direccion` del modelo de dominio: sus campos van separados para facilitar la integración con Andreani.
 * Validaciones en las decisiones de implementación, sección «Direccion».
 */

/** Las 24 jurisdicciones de la República Argentina. */
export enum Provincia {
  BUENOS_AIRES = 'BUENOS_AIRES',
  CIUDAD_AUTONOMA_DE_BUENOS_AIRES = 'CIUDAD_AUTONOMA_DE_BUENOS_AIRES',
  CATAMARCA = 'CATAMARCA',
  CHACO = 'CHACO',
  CHUBUT = 'CHUBUT',
  CORDOBA = 'CORDOBA',
  CORRIENTES = 'CORRIENTES',
  ENTRE_RIOS = 'ENTRE_RIOS',
  FORMOSA = 'FORMOSA',
  JUJUY = 'JUJUY',
  LA_PAMPA = 'LA_PAMPA',
  LA_RIOJA = 'LA_RIOJA',
  MENDOZA = 'MENDOZA',
  MISIONES = 'MISIONES',
  NEUQUEN = 'NEUQUEN',
  RIO_NEGRO = 'RIO_NEGRO',
  SALTA = 'SALTA',
  SAN_JUAN = 'SAN_JUAN',
  SAN_LUIS = 'SAN_LUIS',
  SANTA_CRUZ = 'SANTA_CRUZ',
  SANTA_FE = 'SANTA_FE',
  SANTIAGO_DEL_ESTERO = 'SANTIAGO_DEL_ESTERO',
  TIERRA_DEL_FUEGO = 'TIERRA_DEL_FUEGO',
  TUCUMAN = 'TUCUMAN',
}

/** Nombre de cada provincia en los textos que arma el backend. */
export const NOMBRE_PROVINCIA: Record<Provincia, string> = {
  [Provincia.BUENOS_AIRES]: 'Buenos Aires',
  [Provincia.CIUDAD_AUTONOMA_DE_BUENOS_AIRES]: 'Ciudad Autónoma de Buenos Aires',
  [Provincia.CATAMARCA]: 'Catamarca',
  [Provincia.CHACO]: 'Chaco',
  [Provincia.CHUBUT]: 'Chubut',
  [Provincia.CORDOBA]: 'Córdoba',
  [Provincia.CORRIENTES]: 'Corrientes',
  [Provincia.ENTRE_RIOS]: 'Entre Ríos',
  [Provincia.FORMOSA]: 'Formosa',
  [Provincia.JUJUY]: 'Jujuy',
  [Provincia.LA_PAMPA]: 'La Pampa',
  [Provincia.LA_RIOJA]: 'La Rioja',
  [Provincia.MENDOZA]: 'Mendoza',
  [Provincia.MISIONES]: 'Misiones',
  [Provincia.NEUQUEN]: 'Neuquén',
  [Provincia.RIO_NEGRO]: 'Río Negro',
  [Provincia.SALTA]: 'Salta',
  [Provincia.SAN_JUAN]: 'San Juan',
  [Provincia.SAN_LUIS]: 'San Luis',
  [Provincia.SANTA_CRUZ]: 'Santa Cruz',
  [Provincia.SANTA_FE]: 'Santa Fe',
  [Provincia.SANTIAGO_DEL_ESTERO]: 'Santiago del Estero',
  [Provincia.TIERRA_DEL_FUEGO]: 'Tierra del Fuego',
  [Provincia.TUCUMAN]: 'Tucumán',
};

/** Dirección guardada dentro de la tabla de la entidad que la usa, con el nombre de la propiedad como prefijo. */
@Embeddable()
export class Direccion {
  @Property({ length: 100 })
  calle!: string;

  /** Texto, para admitir valores como «S/N». */
  @Property({ length: 10 })
  numero!: string;

  @Property({ type: 'string', length: 10, nullable: true })
  piso: string | null = null;

  @Property({ type: 'string', length: 10, nullable: true })
  departamento: string | null = null;

  /** Cuatro dígitos o CPA de ocho caracteres (`X5000ABC`), en mayúsculas. */
  @Property({ length: 8 })
  codigoPostal!: string;

  @Property({ length: 100 })
  localidad!: string;

  @Enum({ items: () => Provincia })
  provincia!: Provincia;
}

/** Código postal de 4 dígitos o CPA: letra de provincia, 4 dígitos y 3 letras. */
const FORMATO_CODIGO_POSTAL = /^(\d{4}|[A-Z]\d{4}[A-Z]{3})$/;

/** Texto opcional: vacío, nulo o ausente se guarda como nulo. */
const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .nullish()
    .transform((valor) => valor || null);

/** Dirección de entrada. */
export const direccionSchema = z
  .object({
    calle: z.string().trim().min(1).max(100),
    numero: z.string().trim().min(1).max(10),
    piso: textoOpcional(10),
    departamento: textoOpcional(10),
    codigoPostal: z.string().trim().toUpperCase().regex(FORMATO_CODIGO_POSTAL),
    localidad: z.string().trim().min(1).max(100),
    provincia: z.enum(Provincia),
  })
  .strict()
  .meta({ id: 'DireccionAlta' });
export type DireccionAltaDto = z.infer<typeof direccionSchema>;

/** Dirección de salida. */
export const direccionDto = z
  .object({
    calle: z.string(),
    numero: z.string(),
    piso: z.string().nullable(),
    departamento: z.string().nullable(),
    codigoPostal: z.string(),
    localidad: z.string(),
    provincia: z.enum(Provincia),
  })
  .meta({ id: 'Direccion' });
export type DireccionDto = z.infer<typeof direccionDto>;

/** Dirección en una línea, para los textos que arma el backend: «San Martín 1240, piso 2 - Rafaela, Santa Fe». */
export function direccionEnUnaLinea(d: Direccion): string {
  const interior = [d.piso ? `piso ${d.piso}` : null, d.departamento ? `depto. ${d.departamento}` : null].filter(Boolean);
  return [[`${d.calle} ${d.numero}`, ...interior].join(', '), `${d.localidad}, ${NOMBRE_PROVINCIA[d.provincia]}`].join(' - ');
}

/** Copia una dirección de la entidad al DTO de salida. */
export function mapearDireccion(d: Direccion): DireccionDto {
  return {
    calle: d.calle,
    numero: d.numero,
    piso: d.piso,
    departamento: d.departamento,
    codigoPostal: d.codigoPostal,
    localidad: d.localidad,
    provincia: d.provincia,
  };
}
