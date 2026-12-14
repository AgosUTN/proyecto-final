import { z } from 'zod';

const SEGUNDOS_POR_UNIDAD = { s: 1, m: 60, h: 3600, d: 86400 } as const;

/** Convierte una duración con el formato `<número><s|m|h|d>` (por ejemplo, `3h`) a segundos. */
function duracionEnSegundos(valor: string): number {
  const unidad = valor.slice(-1) as keyof typeof SEGUNDOS_POR_UNIDAD;
  return Number(valor.slice(0, -1)) * SEGUNDOS_POR_UNIDAD[unidad];
}

/** Variable opcional: una cadena vacía (la que pasa compose si no está definida) cuenta como ausente. */
function opcional<T extends z.ZodType>(esquema: T) {
  return z.preprocess((valor) => (valor === '' ? undefined : valor), esquema.optional());
}

const variables = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']),
  PORT: z.coerce.number().int().positive().default(3000),
  /** Base con la que opera el sistema: la del servicio `mysql` o una compartida (convenciones, sección 7.5). */
  BASE_DE_DATOS: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.enum(['local', 'compartida']).default('local'),
  ),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  /**
   * Certificado de la autoridad (PEM) de una base compartida que exige SSL, en una sola línea con `\n` en lugar de los
   * saltos de línea. Sin valor, la conexión no usa SSL.
   */
  DB_SSL_CA: opcional(z.string().transform((valor) => valor.replaceAll('\\n', '\n'))),
  JWT_SECRET: z.string().min(32),
  /** Duración de la sesión, ya convertida a segundos. */
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^[1-9]\d*[smhd]$/)
    .transform(duracionEnSegundos),
  CORS_ORIGIN: z.url(),
  /** Administrador inicial: se crea al arrancar si la base no tiene usuarios (convenciones, sección 7.5). */
  ADMIN_USUARIO: opcional(z.string().trim().min(1).max(50)),
  ADMIN_EMAIL: opcional(z.email().max(254)),
  ADMIN_CONTRASENA: opcional(z.string().min(8).max(72)),
  /** Dónde se guardan los archivos, como las fotos de productos (convenciones, sección 7.6). */
  ALMACENAMIENTO_ARCHIVOS: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.enum(['base-de-datos']).default('base-de-datos'),
  ),
  /** Con qué procesador se cobran los medios de pago que lo requieren (convenciones, sección 7.7). */
  PROCESADOR_PAGOS: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.enum(['simulado', 'mercado-pago']).default('simulado'),
  ),
  /** Credencial y cuenta de Mercado Pago que recibe los cobros. Obligatorias con `PROCESADOR_PAGOS=mercado-pago`. */
  MP_ACCESS_TOKEN: opcional(z.string().trim().min(1)),
  MP_USER_ID: opcional(z.string().trim().regex(/^\d+$/)),
  /** Identificadores externos de la sucursal y la caja, que crea `npm run mp:configurar`. Solo letras y números. */
  MP_EXTERNAL_STORE_ID: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.string().regex(/^[A-Za-z0-9]{1,60}$/).default('SUCURSAL01'),
  ),
  MP_EXTERNAL_POS_ID: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.string().regex(/^[A-Za-z0-9]{1,40}$/).default('SUCURSAL01CAJA01'),
  ),
  /** Con qué servicio se envían los correos electrónicos (convenciones, sección 7.9). */
  SERVICIO_CORREO: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.enum(['simulado', 'smtp']).default('simulado'),
  ),
  /** Servidor de correo saliente. Obligatorias, salvo el usuario y la contraseña, con `SERVICIO_CORREO=smtp`. */
  SMTP_HOST: opcional(z.string().trim().min(1).max(253)),
  SMTP_PORT: opcional(z.coerce.number().int().positive().max(65535)),
  SMTP_USUARIO: opcional(z.string().min(1).max(254)),
  SMTP_CONTRASENA: opcional(z.string().min(1)),
  /** Dirección que figura como remitente de los correos: `sistema@empresa.com` o `Nombre <sistema@empresa.com>`. */
  CORREO_REMITENTE: opcional(z.string().trim().min(3).max(320)),
  /** Con qué servicio se autorizan las facturas y sus notas ante ARCA (convenciones, sección 7.11). */
  SERVICIO_ARCA: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.enum(['simulado', 'homologacion', 'produccion']).default('simulado'),
  ),
  /** Certificado y clave privada del negocio ante ARCA: el archivo PEM, codificado en base64. Obligatorios sin el simulador. */
  ARCA_CERTIFICADO: opcional(z.base64().min(1)),
  ARCA_CLAVE_PRIVADA: opcional(z.base64().min(1)),
  /** Con qué servicio se publica el catálogo en la tienda online de Tiendanube (convenciones, sección 7.12). */
  SERVICIO_TIENDANUBE: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.enum(['simulado', 'api']).default('simulado'),
  ),
  /** Versión de la API de Tiendanube. */
  TIENDANUBE_API_VERSION: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.string().regex(/^(\d{4}-\d{2}|v1)$/).default('2025-03'),
  ),
  /**
   * Si este backend envía los cambios a la tienda online e importa sus compras. Con una base compartida por varios, solo
   * uno la tiene activa.
   */
  TIENDANUBE_SINCRONIZACION: z.preprocess(
    (valor) => (valor === '' ? undefined : valor),
    z.enum(['activa', 'inactiva']).default('activa'),
  ),
});

/**
 * Con `SERVICIO_CORREO=smtp`, el servidor, el puerto y el remitente son obligatorios. Con `SERVICIO_ARCA` distinto de
 * `simulado`, el certificado y la clave privada. Con `PROCESADOR_PAGOS=mercado-pago`, la credencial y la cuenta.
 */
export const esquemaEnv = variables.superRefine((valores, contexto) => {
  const obligatorias: (keyof typeof valores)[] = [
    ...(valores.SERVICIO_CORREO === 'smtp' ? (['SMTP_HOST', 'SMTP_PORT', 'CORREO_REMITENTE'] as const) : []),
    ...(valores.SERVICIO_ARCA !== 'simulado' ? (['ARCA_CERTIFICADO', 'ARCA_CLAVE_PRIVADA'] as const) : []),
    ...(valores.PROCESADOR_PAGOS === 'mercado-pago' ? (['MP_ACCESS_TOKEN', 'MP_USER_ID'] as const) : []),
  ];
  for (const variable of obligatorias) {
    if (valores[variable] === undefined) {
      contexto.addIssue({ code: 'custom', path: [variable], message: 'Obligatoria con el servicio configurado.' });
    }
  }
});

export type Env = z.infer<typeof esquemaEnv>;

const DESCRIPCION_POR_CODIGO: Record<string, string> = {
  invalid_type: 'ausente o con un tipo incorrecto',
  too_small: 'valor demasiado corto o pequeño',
  invalid_format: 'formato inválido',
  invalid_value: 'valor no permitido',
  custom: 'obligatoria con el servicio configurado',
};

/**
 * Con `BASE_DE_DATOS=compartida`, las variables `DB_*` son las de la base compartida. Una que falte queda sin valor, para
 * que la validación la informe y el servidor no arranque sobre la base local. La base local nunca usa SSL.
 */
export function elegirBaseDeDatos(entorno: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (entorno.BASE_DE_DATOS !== 'compartida') return { ...entorno, DB_SSL_CA: undefined };
  return {
    ...entorno,
    DB_HOST: entorno.COMPARTIDA_DB_HOST || undefined,
    DB_PORT: entorno.COMPARTIDA_DB_PORT || undefined,
    DB_NAME: entorno.COMPARTIDA_DB_NAME || undefined,
    DB_USER: entorno.COMPARTIDA_DB_USER || undefined,
    DB_PASSWORD: entorno.COMPARTIDA_DB_PASSWORD || undefined,
    DB_SSL_CA: entorno.COMPARTIDA_DB_SSL_CA || undefined,
  };
}

function cargarEnv(): Env {
  const resultado = esquemaEnv.safeParse(elegirBaseDeDatos(process.env));
  if (resultado.success) return resultado.data;

  const detalle = resultado.error.issues
    .map((issue) => `${issue.path.join('.')} (${DESCRIPCION_POR_CODIGO[issue.code] ?? 'valor inválido'})`)
    .join(', ');
  throw new Error(`Configuración inválida. Variables de entorno con error: ${detalle}.`);
}

/** Variables de entorno validadas. Si alguna falta o es inválida, el servidor no arranca. */
export const env = cargarEnv();
