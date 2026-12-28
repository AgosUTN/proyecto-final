import { sumarDias } from '../../shared/fecha';
import { ArcaNoDisponible, type AutorizadorComprobantes, type SolicitudAutorizacion } from './arca';
import { codigoDeComprobante } from './codigos';

/** Centavos con los que termina el importe de un comprobante que el simulador rechaza. */
const CENTAVOS_DE_RECHAZO = 97;
/** Centavos con los que termina el importe de un comprobante cuya primera solicitud el simulador no responde. */
const CENTAVOS_DE_CAIDA = 98;
/** Días de vigencia del código de autorización de prueba. */
const DIAS_DE_VIGENCIA = 10;

/** Comprobantes cuya primera solicitud quedó sin respuesta. Se pierde al reiniciar el servidor. */
const sinRespuesta = new Set<string>();

const claveDe = (s: SolicitudAutorizacion) => [s.puntoVenta, s.tipo, s.letra, s.numero].join('-');

/**
 * Código de autorización de prueba: 14 dígitos que empiezan con 9, seguidos del tipo de comprobante, el punto de venta
 * y el número. No es un CAE de ARCA y no tiene validez fiscal.
 */
function codigoDePrueba(s: SolicitudAutorizacion): string {
  const tipo = String(codigoDeComprobante(s.tipo, s.letra) ?? 0).padStart(3, '0');
  const puntoVenta = String(s.puntoVenta % 100).padStart(2, '0');
  return `9${tipo}${puntoVenta}${String(s.numero % 100_000_000).padStart(8, '0')}`;
}

/** Olvida las solicitudes que el simulador dejó sin respuesta. Lo usan los tests. */
export function reiniciarArcaSimulado(): void {
  sinRespuesta.clear();
}

/**
 * Autorización simulada: no se comunica con ARCA y otorga un código de prueba con diez días de vigencia. Para probar
 * los demás resultados (decisiones de implementación, COMPROBANTE), rechaza los comprobantes cuyo importe termina en
 * ,97 y no responde la primera solicitud de los que terminan en ,98, que el reintento autoriza. Son reglas provisorias
 * del modo de prueba.
 */
export const arcaSimulado: AutorizadorComprobantes = {
  async autorizar(solicitud) {
    const centavos = solicitud.importeTotal % 100;
    if (centavos === CENTAVOS_DE_RECHAZO) {
      return { aprobado: false, motivo: 'El simulador de ARCA rechaza los comprobantes cuyo importe termina en ,97.' };
    }
    const clave = claveDe(solicitud);
    if (centavos === CENTAVOS_DE_CAIDA && !sinRespuesta.has(clave)) {
      sinRespuesta.add(clave);
      throw new ArcaNoDisponible('El simulador de ARCA no responde la primera solicitud de un importe terminado en ,98.');
    }
    sinRespuesta.delete(clave);
    return { aprobado: true, codigo: codigoDePrueba(solicitud), vencimiento: sumarDias(solicitud.fecha, DIAS_DE_VIGENCIA) };
  },

  /**
   * El simulador no registra lo que autoriza: el comprobante que recibe un código lo guarda en la misma operación, y uno
   * que quedó pendiente nunca fue autorizado.
   */
  async consultar() {
    return null;
  },
};
