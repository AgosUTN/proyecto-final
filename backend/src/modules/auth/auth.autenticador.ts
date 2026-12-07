import { generateSecret, generateURI, verifySync } from 'otplib';
import QRCode from 'qrcode';
import { cifrar, descifrar } from '../../shared/cifrado';

/** Nombre con el que la cuenta figura en la aplicación de autenticador. */
const EMISOR = 'Champagne Florentina';

/** Segundos de diferencia de hora admitidos: se acepta el código del intervalo anterior o del siguiente. */
const TOLERANCIA = 30;

const USO_DE_LA_CLAVE = 'secreto-autenticador';

/**
 * Aplicación de autenticador (decisiones de implementación, USUARIO): códigos TOTP de 6 dígitos que cambian cada 30
 * segundos, con los valores por defecto de `otplib`, que son los que usan las aplicaciones de autenticador.
 */
export const autenticador = {
  /** Clave nueva, en base32, para registrar en la aplicación. */
  nuevaClave(): string {
    return generateSecret();
  },

  /** La clave se guarda cifrada en `USUARIO.secreto_autenticador`. */
  cifrar(clave: string): string {
    return cifrar(clave, USO_DE_LA_CLAVE);
  },

  descifrar(secreto: string): string | null {
    return descifrar(secreto, USO_DE_LA_CLAVE);
  },

  /** Código QR, como imagen PNG en una URL de datos, con la clave y el nombre de la cuenta. */
  qr(nombreUsuario: string, clave: string): Promise<string> {
    const uri = generateURI({ issuer: EMISOR, label: nombreUsuario, secret: clave });
    return QRCode.toDataURL(uri, { errorCorrectionLevel: 'M', margin: 2, width: 240 });
  },

  /**
   * Intervalo de 30 segundos al que pertenece un código correcto, o `null` si el código no es válido. Con `ultimoPaso`,
   * no se acepta un código de ese intervalo ni de uno anterior: cada código sirve una sola vez.
   */
  pasoDe(clave: string, codigo: string, ultimoPaso?: number | null): number | null {
    try {
      const resultado = verifySync({
        secret: clave,
        token: codigo,
        epochTolerance: TOLERANCIA,
        ...(ultimoPaso == null ? {} : { afterTimeStep: ultimoPaso }),
      });
      // El resultado de TOTP informa su intervalo; el tipo de otplib también contempla HOTP, que no lo tiene
      return resultado.valid && 'timeStep' in resultado ? resultado.timeStep : null;
    } catch {
      return null;
    }
  },
};
