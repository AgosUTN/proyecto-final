import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';

const claves = new Map<string, Buffer>();

/**
 * Clave de 256 bits derivada de `JWT_SECRET` para un uso determinado (HKDF-SHA256). Cada uso tiene su propia clave, de
 * modo que lo firmado o cifrado para uno no sirve para otro ni como sesión.
 */
export function claveDerivada(uso: string): Buffer {
  let clave = claves.get(uso);
  if (!clave) {
    clave = Buffer.from(hkdfSync('sha256', env.JWT_SECRET, Buffer.alloc(0), uso, 32));
    claves.set(uso, clave);
  }
  return clave;
}

const SEPARADOR = '.';

/** Cifra un texto con AES-256-GCM. Devuelve `vector.etiqueta.cifrado`, cada parte en base64url. */
export function cifrar(texto: string, uso: string): string {
  const vector = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', claveDerivada(uso), vector);
  const cifrado = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()]);
  return [vector, cifrador.getAuthTag(), cifrado].map((parte) => parte.toString('base64url')).join(SEPARADOR);
}

/** Descifra lo que devolvió `cifrar` con el mismo uso; `null` si el valor está alterado o no tiene el formato. */
export function descifrar(valor: string, uso: string): string | null {
  const partes = valor.split(SEPARADOR).map((parte) => Buffer.from(parte, 'base64url'));
  if (partes.length !== 3) return null;
  const [vector, etiqueta, cifrado] = partes as [Buffer, Buffer, Buffer];
  if (vector.length !== 12 || etiqueta.length !== 16) return null;
  try {
    const descifrador = createDecipheriv('aes-256-gcm', claveDerivada(uso), vector);
    descifrador.setAuthTag(etiqueta);
    return Buffer.concat([descifrador.update(cifrado), descifrador.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** HMAC-SHA256 de un texto con la clave de ese uso, en hexadecimal (64 caracteres). */
export function huella(texto: string, uso: string): string {
  return createHmac('sha256', claveDerivada(uso)).update(texto).digest('hex');
}

/** Compara dos textos sin que el tiempo de respuesta revele dónde difieren. */
export function iguales(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}
