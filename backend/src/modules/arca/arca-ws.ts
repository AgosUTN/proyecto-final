import type { AutorizadorComprobantes, ResultadoAutorizacion, SolicitudAutorizacion } from './arca';
import { codigoDeAlicuota, codigoDeComprobante, documentoDelReceptor } from './codigos';
import { obtenerAcceso, olvidarAcceso, type Acceso } from './wsaa';
import { consultarComprobante, CredencialRechazada, solicitarCae, ultimoAutorizado } from './wsfe';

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

/**
 * Autorización ante ARCA con sus servicios web: la credencial se obtiene del servicio de autenticación (WSAA) y el CAE,
 * del de facturación electrónica (WSFEv1). El entorno, homologación o producción, sale de `SERVICIO_ARCA`.
 */
export const arcaWs: AutorizadorComprobantes = {
  async autorizar(solicitud) {
    const tipo = codigoDeComprobante(solicitud.tipo, solicitud.letra);
    if (tipo === null) return { aprobado: false, motivo: 'ARCA no autoriza este tipo de comprobante.' };
    const sinCodigo = solicitud.alicuotas.find((a) => codigoDeAlicuota(a.alicuota) === null);
    if (sinCodigo) {
      return { aprobado: false, motivo: `ARCA no admite la alícuota de IVA del ${sinCodigo.alicuota} %.` };
    }

    try {
      return await autorizarCon(await obtenerAcceso(SERVICIO), solicitud, tipo);
    } catch (error) {
      if (!(error instanceof CredencialRechazada)) throw error;
      // La credencial guardada dejó de servir: se pide otra y se repite la solicitud una sola vez
      await olvidarAcceso(SERVICIO);
      return autorizarCon(await obtenerAcceso(SERVICIO), solicitud, tipo);
    }
  },
};
