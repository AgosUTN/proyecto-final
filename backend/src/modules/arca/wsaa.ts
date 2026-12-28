import { env } from '../../config/env';
import { cifrar, descifrar } from '../../shared/cifrado';
import { emAparte } from '../../shared/db/orm';
import { AccesoArca } from './acceso-arca.entity';
import { llamarSoap, textoDe } from './soap';

/** Servicio de autenticación y autorización de ARCA (WSAA), por entorno. */
const DIRECCIONES = {
  homologacion: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
  produccion: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
} as const;

/** Uso de la clave derivada con la que se cifra la credencial guardada (convenciones, sección 6.1). */
const USO_CIFRADO = 'acceso-arca';
/** Tiempo máximo de espera del servicio de autenticación, que demora más que el de facturación, en milisegundos. */
const ESPERA_DEL_ACCESO = 30_000;
/** Margen con el que una credencial se considera vencida, en milisegundos. */
const MARGEN_DE_VENCIMIENTO = 5 * 60 * 1000;
/** Margen de las fechas del pedido, por la diferencia entre el reloj del servidor y el de ARCA, en milisegundos. */
const MARGEN_DE_RELOJ = 10 * 60 * 1000;

/** Credencial vigente ante un servicio de ARCA. */
export interface Acceso {
  token: string;
  firma: string;
  vencimiento: Date;
}

type Entorno = keyof typeof DIRECCIONES;

const enMemoria = new Map<string, Acceso>();

const vigente = (acceso: Acceso | undefined): acceso is Acceso =>
  acceso !== undefined && acceso.vencimiento.getTime() - MARGEN_DE_VENCIMIENTO > Date.now();

/** Instante con la diferencia horaria de Argentina, como lo espera ARCA: `2026-12-08T10:00:00-03:00`. */
function instanteArgentino(instante: Date): string {
  return `${new Date(instante.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 19)}-03:00`;
}

/** Pedido de acceso a un servicio (ticket de requerimiento de acceso). */
export function pedidoDeAcceso(servicio: string, ahora: Date = new Date()): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header>' +
    `<uniqueId>${Math.floor(ahora.getTime() / 1000)}</uniqueId>` +
    `<generationTime>${instanteArgentino(new Date(ahora.getTime() - MARGEN_DE_RELOJ))}</generationTime>` +
    `<expirationTime>${instanteArgentino(new Date(ahora.getTime() + MARGEN_DE_RELOJ))}</expirationTime>` +
    `</header><service>${servicio}</service></loginTicketRequest>`
  );
}

/**
 * Firma un contenido con el certificado y la clave privada del negocio, en formato CMS (PKCS #7 con el contenido
 * incluido y SHA-256), y lo devuelve en base64. `node-forge` se carga recién al firmar: el simulador no lo necesita.
 */
export async function firmarCms(contenido: string, certificadoPem: string, clavePem: string): Promise<string> {
  const { default: forge } = await import('node-forge');
  const certificado = forge.pki.certificateFromPem(certificadoPem);
  const firmado = forge.pkcs7.createSignedData();
  firmado.content = forge.util.createBuffer(contenido, 'utf8');
  firmado.addCertificate(certificado);
  firmado.addSigner({
    key: forge.pki.privateKeyFromPem(clavePem),
    certificate: certificado,
    digestAlgorithm: forge.pki.oids['sha256'] as string,
    authenticatedAttributes: [
      { type: forge.pki.oids['contentType'] as string, value: forge.pki.oids['data'] as string },
      { type: forge.pki.oids['messageDigest'] as string },
      // forge admite la fecha como objeto, aunque sus tipos declaren un texto
      { type: forge.pki.oids['signingTime'] as string, value: new Date() as unknown as string },
    ],
  });
  firmado.sign();
  return forge.util.encode64(forge.asn1.toDer(firmado.toAsn1()).getBytes());
}

const pemDe = (base64: string | undefined) => Buffer.from(base64 ?? '', 'base64').toString('utf8');

/** Identificador del atributo `serialNumber` de un nombre X.500, donde ARCA indica el CUIT: «CUIT 20123456786». */
const OID_SERIAL_NUMBER = '2.5.4.5';

/**
 * CUIT del certificado del negocio, que ARCA incluye en su sujeto como «CUIT 20123456786»; `null` si no lo indica. Por
 * defecto lee el certificado configurado (`ARCA_CERTIFICADO`).
 */
export async function cuitDelCertificado(certificadoPem: string = pemDe(env.ARCA_CERTIFICADO)): Promise<string | null> {
  const { default: forge } = await import('node-forge');
  const campo = forge.pki.certificateFromPem(certificadoPem).subject.getField({ type: OID_SERIAL_NUMBER }) as
    | { value: string }
    | null;
  return /^CUIT (\d{11})$/.exec(campo?.value.trim() ?? '')?.[1] ?? null;
}

/** Texto con el que ARCA informa que ya otorgó a este certificado una credencial que todavía rige. */
const CREDENCIAL_YA_OTORGADA = /ya posee un TA/i;

async function solicitarAcceso(entorno: Entorno, servicio: string): Promise<Acceso> {
  const cms = await firmarCms(pedidoDeAcceso(servicio), pemDe(env.ARCA_CERTIFICADO), pemDe(env.ARCA_CLAVE_PRIVADA));
  let respuesta: string;
  try {
    respuesta = await llamarSoap(
      DIRECCIONES[entorno],
      '',
      `<loginCms xmlns="http://wsaa.view.sua.dvadac.desein.afip.gov"><in0>${cms}</in0></loginCms>`,
      ESPERA_DEL_ACCESO,
    );
  } catch (error) {
    if (error instanceof Error && CREDENCIAL_YA_OTORGADA.test(error.message)) {
      throw new Error(
        'ARCA ya otorgó a este certificado una credencial vigente que el sistema no conserva. Otorga otra cuando esa ' +
          'vence, dentro de las doce horas de su emisión, o para un certificado nuevo.',
        { cause: error },
      );
    }
    throw error;
  }
  // El ticket de acceso llega como un documento XML dentro del texto de la respuesta
  const ticket = textoDe(respuesta, 'loginCmsReturn') ?? '';
  const [token, firma, vencimiento] = [textoDe(ticket, 'token'), textoDe(ticket, 'sign'), textoDe(ticket, 'expirationTime')];
  if (!token || !firma || !vencimiento || Number.isNaN(Date.parse(vencimiento))) {
    throw new Error('La respuesta de acceso de ARCA no tiene el formato esperado.');
  }
  return { token, firma, vencimiento: new Date(vencimiento) };
}

/**
 * Credencial vigente para un servicio de ARCA. La pide una vez y la conserva, en memoria y en la base, hasta poco
 * antes de su vencimiento. Se guarda fuera de la transacción en curso: sigue vigente aunque la operación se revierta.
 */
export async function obtenerAcceso(servicio: string): Promise<Acceso> {
  const entorno: Entorno = env.SERVICIO_ARCA === 'produccion' ? 'produccion' : 'homologacion';
  const clave = `${entorno}:${servicio}`;
  const recordado = enMemoria.get(clave);
  if (vigente(recordado)) return recordado;

  const base = emAparte();
  const guardado = await base.findOne(AccesoArca, { entorno, servicio });
  if (guardado) {
    const credencial = descifrar(guardado.credencial, USO_CIFRADO);
    const partes = credencial ? (JSON.parse(credencial) as { token: string; firma: string }) : null;
    const acceso = partes ? { ...partes, vencimiento: guardado.vencimiento } : undefined;
    if (vigente(acceso)) {
      enMemoria.set(clave, acceso);
      return acceso;
    }
  }

  const acceso = await solicitarAcceso(entorno, servicio);
  const credencial = cifrar(JSON.stringify({ token: acceso.token, firma: acceso.firma }), USO_CIFRADO);
  if (guardado) Object.assign(guardado, { credencial, vencimiento: acceso.vencimiento });
  else base.create(AccesoArca, { entorno, servicio, credencial, vencimiento: acceso.vencimiento });
  await base.flush();
  enMemoria.set(clave, acceso);
  return acceso;
}

/** Descarta la credencial recordada de un servicio, cuando ARCA deja de aceptarla. */
export async function olvidarAcceso(servicio: string): Promise<void> {
  const entorno: Entorno = env.SERVICIO_ARCA === 'produccion' ? 'produccion' : 'homologacion';
  enMemoria.delete(`${entorno}:${servicio}`);
  await emAparte().nativeDelete(AccesoArca, { entorno, servicio });
}
