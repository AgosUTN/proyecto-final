import { cuitConGuiones } from '../../shared/cuit';
import type { AutorizadorComprobantes, ResultadoAutorizacion, SolicitudAutorizacion } from './arca';
import { codigoDeAlicuota, codigoDeComprobante, documentoDelReceptor } from './codigos';
import { cuitDelCertificado, obtenerAcceso, olvidarAcceso, type Acceso } from './wsaa';
import { consultarComprobante, CredencialRechazada, CuitNoAutorizado, solicitarCae, ultimoAutorizado } from './wsfe';

/** Servicio de ARCA para el que se pide la credencial: facturación electrónica. */
const SERVICIO = 'wsfe';

/**
 * Solicita la autorización con una credencial ya obtenida. Antes consulta el último número que ARCA autorizó, porque
 * solo autoriza el siguiente (RNS-CMP-07):
 * - Si el número ya está autorizado y es este mismo comprobante (una solicitud anterior cuya respuesta se perdió),
 *   toma su CAE.
 * - Si la numeración no coincide, lo informa como rechazo, sin solicitar el CAE.
 */
async function autorizarCon(acceso: Acceso, s: SolicitudAutorizacion, tipo: number): Promise<ResultadoAutorizacion> {
  const ultimo = await ultimoAutorizado(acceso, s.cuitEmisor, s.puntoVenta, tipo);
  if (ultimo >= s.numero) {
    const existente = await consultarComprobante(acceso, s.cuitEmisor, s.puntoVenta, tipo, s.numero);
    const mismo =
      existente !== null &&
      existente.importeTotal === s.importeTotal &&
      BigInt(existente.documento || '0') === BigInt(documentoDelReceptor(s.receptor).numero);
    if (mismo) return { aprobado: true, codigo: existente.codigo, vencimiento: existente.vencimiento };
    return {
      aprobado: false,
      motivo: `ARCA ya tiene autorizado otro comprobante con el número ${s.numero}. El último autorizado es el ${ultimo}.`,
    };
  }
  if (ultimo < s.numero - 1) {
    return {
      aprobado: false,
      motivo: `La numeración no coincide con la de ARCA, cuyo último comprobante autorizado es el ${ultimo}.`,
    };
  }
  return solicitarCae(acceso, s);
}

/** Ejecuta una operación con la credencial vigente; si ARCA ya no la acepta, pide otra y la repite una sola vez. */
async function conCredencial<T>(operacion: (acceso: Acceso) => Promise<T>): Promise<T> {
  try {
    return await operacion(await obtenerAcceso(SERVICIO));
  } catch (error) {
    if (!(error instanceof CredencialRechazada)) throw error;
    await olvidarAcceso(SERVICIO);
    return operacion(await obtenerAcceso(SERVICIO));
  }
}

/**
 * Autorización ante ARCA con sus servicios web: la credencial se obtiene del servicio de autenticación (WSAA) y el CAE,
 * del de facturación electrónica (WSFEv1). El entorno, homologación o producción, sale de `SERVICIO_ARCA`.
 *
 * El comprobante se presenta con el CUIT del certificado (decisiones de implementación, COMPROBANTE): si el de los
 * datos fiscales es otro, o si ARCA informa que el certificado no puede facturar con él, se informa como un rechazo y
 * la credencial vigente se conserva.
 */
export const arcaWs: AutorizadorComprobantes = {
  async autorizar(solicitud) {
    const tipo = codigoDeComprobante(solicitud.tipo, solicitud.letra);
    if (tipo === null) return { aprobado: false, motivo: 'ARCA no autoriza este tipo de comprobante.' };
    const sinCodigo = solicitud.alicuotas.find((a) => codigoDeAlicuota(a.alicuota) === null);
    if (sinCodigo) {
      return { aprobado: false, motivo: `ARCA no admite la alícuota de IVA del ${sinCodigo.alicuota} %.` };
    }

    const cuitCertificado = await cuitDelCertificado();
    if (cuitCertificado === null) {
      return { aprobado: false, motivo: 'El certificado de ARCA no indica el CUIT del negocio.' };
    }
    if (cuitCertificado !== solicitud.cuitEmisor) {
      return {
        aprobado: false,
        motivo:
          `El CUIT del comprobante (${cuitConGuiones(solicitud.cuitEmisor)}) no coincide con el del certificado de ARCA ` +
          `(${cuitConGuiones(cuitCertificado)}). El CUIT se toma de los datos fiscales.`,
      };
    }

    try {
      return await conCredencial((acceso) => autorizarCon(acceso, solicitud, tipo));
    } catch (error) {
      if (!(error instanceof CuitNoAutorizado)) throw error;
      return {
        aprobado: false,
        motivo: `ARCA no autoriza al certificado a facturar con el CUIT ${cuitConGuiones(solicitud.cuitEmisor)}: ${error.message}`,
      };
    }
  },

  /**
   * Consulta el comprobante que ARCA tiene autorizado con una numeración. Si ARCA informa que el certificado no puede
   * facturar con el CUIT del comprobante, ese certificado no pudo autorizarlo: no lo tiene registrado.
   */
  async consultar(n) {
    const tipo = codigoDeComprobante(n.tipo, n.letra);
    if (tipo === null) return null;
    try {
      return await conCredencial((acceso) => consultarComprobante(acceso, n.cuitEmisor, n.puntoVenta, tipo, n.numero));
    } catch (error) {
      if (error instanceof CuitNoAutorizado) return null;
      throw error;
    }
  },
};
