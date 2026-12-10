import { env } from '../../config/env';
import { LetraComprobante } from '../comprobantes/comprobante.entity';
import type { ResultadoAutorizacion, SolicitudAutorizacion } from './arca';
import { codigoDeAlicuota, codigoDeComprobante, codigoDeCondicionIva, documentoDelReceptor } from './codigos';
import { elemento, elementos, escaparXml, llamarSoap, textoDe } from './soap';
import type { Acceso } from './wsaa';

/** Servicio de facturación electrónica de ARCA (WSFEv1), por entorno. */
const DIRECCIONES = {
  homologacion: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx',
  produccion: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx',
} as const;

const ESPACIO = 'http://ar.gov.afip.dif.FEV1/';
/** Concepto del comprobante: 1, productos. El bazar no factura servicios. */
const CONCEPTO_PRODUCTOS = 1;
/** Código de error con el que ARCA informa que no acepta la credencial (validación del token). */
const ERRORES_DE_CREDENCIAL: ReadonlySet<string> = new Set(['600']);
/** Código de error con el que ARCA informa que no tiene el comprobante consultado. */
const SIN_RESULTADOS = '602';

/**
 * Texto con el que ARCA informa, dentro de un error de validación del token, que el certificado no puede facturar con
 * el CUIT indicado. La credencial sigue siendo válida.
 */
const SIN_RELACION_CON_EL_CUIT = /lista de relaciones/i;

/** ARCA no aceptó la credencial: hay que pedir otra. */
export class CredencialRechazada extends Error {}

/** El certificado no puede facturar con el CUIT del comprobante: la credencial sirve, pero no para ese CUIT. */
export class CuitNoAutorizado extends Error {}

/** `1999` centavos → `19.99`. */
const importe = (centavos: number) => (centavos / 100).toFixed(2);
/** `2026-12-08` → `20261208`. */
const fechaCompacta = (dia: string) => dia.replace(/-/g, '');
/** `20261218` → `2026-12-18`. */
const fechaConGuiones = (compacta: string) => `${compacta.slice(0, 4)}-${compacta.slice(4, 6)}-${compacta.slice(6, 8)}`;

const autenticacion = (acceso: Acceso, cuit: string) =>
  `<Auth><Token>${escaparXml(acceso.token)}</Token><Sign>${escaparXml(acceso.firma)}</Sign><Cuit>${cuit}</Cuit></Auth>`;

/** Mensajes de una lista de errores u observaciones de ARCA: «10016: El número no es el próximo a autorizar». */
function mensajesDe(xml: string, lista: 'Errors' | 'Observaciones', item: 'Err' | 'Obs'): { codigo: string; texto: string }[] {
  return elementos(elemento(xml, lista) ?? '', item).map((entrada) => ({
    codigo: textoDe(entrada, 'Code') ?? '',
    texto: `${textoDe(entrada, 'Code') ?? ''}: ${textoDe(entrada, 'Msg') ?? ''}`.trim(),
  }));
}

async function llamar(operacion: string, contenido: string): Promise<string> {
  const entorno = env.SERVICIO_ARCA === 'produccion' ? 'produccion' : 'homologacion';
  const respuesta = await llamarSoap(
    DIRECCIONES[entorno],
    `${ESPACIO}${operacion}`,
    `<${operacion} xmlns="${ESPACIO}">${contenido}</${operacion}>`,
  );
  const resultado = elemento(respuesta, `${operacion}Result`);
  if (resultado === null) throw new Error(`La respuesta de ARCA a ${operacion} no tiene el formato esperado.`);
  return resultado;
}

/**
 * Falla con los errores que informa una respuesta. Con los de credencial, pide que se descarte, salvo que ARCA indique
 * que el certificado no puede facturar con ese CUIT: otra credencial tampoco serviría y ARCA no la otorga mientras rige
 * la actual.
 */
function fallarConErrores(resultado: string, operacion: string): never {
  const errores = mensajesDe(resultado, 'Errors', 'Err');
  const detalle = errores.map((error) => error.texto).join(' · ') || 'sin detalle';
  const deCredencial = errores.filter((error) => ERRORES_DE_CREDENCIAL.has(error.codigo));
  if (deCredencial.some((error) => SIN_RELACION_CON_EL_CUIT.test(error.texto))) throw new CuitNoAutorizado(detalle);
  if (deCredencial.length > 0) throw new CredencialRechazada(detalle);
  throw new Error(`ARCA no resolvió ${operacion}: ${detalle}`);
}

/** Número del último comprobante autorizado de un punto de venta y un tipo; 0 si todavía no hay. */
export async function ultimoAutorizado(acceso: Acceso, cuit: string, puntoVenta: number, tipo: number): Promise<number> {
  const resultado = await llamar(
    'FECompUltimoAutorizado',
    `${autenticacion(acceso, cuit)}<PtoVta>${puntoVenta}</PtoVta><CbteTipo>${tipo}</CbteTipo>`,
  );
  // Ante un error, ARCA responde igual con el número 0: los errores se revisan antes
  const numero = textoDe(resultado, 'CbteNro');
  if (mensajesDe(resultado, 'Errors', 'Err').length > 0 || numero === null || !/^\d+$/.test(numero)) {
    fallarConErrores(resultado, 'el último comprobante autorizado');
  }
  return Number(numero);
}

/** Comprobante que ARCA ya tiene autorizado. Los importes van en centavos. */
export interface ComprobanteEnArca {
  codigo: string;
  vencimiento: string;
  importeTotal: number;
  /** Número de documento del receptor, sin separadores. */
  documento: string;
}

/** Comprobante autorizado con ese número; `null` si ARCA no lo tiene. */
export async function consultarComprobante(
  acceso: Acceso,
  cuit: string,
  puntoVenta: number,
  tipo: number,
  numero: number,
): Promise<ComprobanteEnArca | null> {
  const resultado = await llamar(
    'FECompConsultar',
    `${autenticacion(acceso, cuit)}<FeCompConsReq><CbteTipo>${tipo}</CbteTipo><CbteNro>${numero}</CbteNro>` +
      `<PtoVta>${puntoVenta}</PtoVta></FeCompConsReq>`,
  );
  const errores = mensajesDe(resultado, 'Errors', 'Err');
  if (errores.some((error) => error.codigo === SIN_RESULTADOS)) return null;
  if (errores.length > 0) fallarConErrores(resultado, 'la consulta del comprobante');
  const datos = elemento(resultado, 'ResultGet');
  const [codigo, vencimiento, total] = datos
    ? [textoDe(datos, 'CodAutorizacion'), textoDe(datos, 'FchVto'), textoDe(datos, 'ImpTotal')]
    : [null, null, null];
  if (!datos || !codigo || !vencimiento || total === null) return null;
  return {
    codigo,
    vencimiento: fechaConGuiones(vencimiento),
    importeTotal: Math.round(Number(total) * 100),
    documento: textoDe(datos, 'DocNro') ?? '',
  };
}

/** Detalle de un comprobante como lo espera ARCA, con los elementos en el orden de su contrato. */
export function detalleDe(s: SolicitudAutorizacion): string {
  const documento = documentoDelReceptor(s.receptor);
  // La letra C no discrimina el IVA: todo su importe es neto
  const sinIva = s.letra === LetraComprobante.C;
  const neto = sinIva ? s.importeTotal : s.importeNeto;
  const asociado = s.asociado
    ? '<CbtesAsoc><CbteAsoc>' +
      `<Tipo>${codigoDeComprobante(s.asociado.tipo, s.asociado.letra)}</Tipo><PtoVta>${s.asociado.puntoVenta}</PtoVta>` +
      `<Nro>${s.asociado.numero}</Nro><Cuit>${s.cuitEmisor}</Cuit><CbteFch>${fechaCompacta(s.asociado.fecha)}</CbteFch>` +
      '</CbteAsoc></CbtesAsoc>'
    : '';
  const iva =
    sinIva || s.alicuotas.length === 0
    ? ''
    : `<Iva>${s.alicuotas
        .map(
          (a) =>
            `<AlicIva><Id>${codigoDeAlicuota(a.alicuota)}</Id><BaseImp>${importe(a.base)}</BaseImp>` +
            `<Importe>${importe(a.iva)}</Importe></AlicIva>`,
        )
        .join('')}</Iva>`;
  return (
    '<FECAEDetRequest>' +
    `<Concepto>${CONCEPTO_PRODUCTOS}</Concepto><DocTipo>${documento.tipo}</DocTipo><DocNro>${documento.numero}</DocNro>` +
    `<CbteDesde>${s.numero}</CbteDesde><CbteHasta>${s.numero}</CbteHasta><CbteFch>${fechaCompacta(s.fecha)}</CbteFch>` +
    `<ImpTotal>${importe(s.importeTotal)}</ImpTotal><ImpTotConc>0.00</ImpTotConc><ImpNeto>${importe(neto)}</ImpNeto>` +
    `<ImpOpEx>${importe(sinIva ? 0 : s.importeExento)}</ImpOpEx><ImpTrib>0.00</ImpTrib>` +
    `<ImpIVA>${importe(sinIva ? 0 : s.importeIva)}</ImpIVA><MonId>PES</MonId><MonCotiz>1</MonCotiz>` +
    `<CondicionIVAReceptorId>${codigoDeCondicionIva(s.receptor.condicionIva)}</CondicionIVAReceptorId>` +
    `${asociado}${iva}</FECAEDetRequest>`
  );
}

/** Interpreta la respuesta de ARCA a una solicitud de CAE. Falla si no trae un resultado. */
export function resultadoDe(respuesta: string): ResultadoAutorizacion {
  const detalle = elemento(respuesta, 'FECAEDetResponse') ?? '';
  const resultado = textoDe(detalle, 'Resultado') ?? textoDe(elemento(respuesta, 'FeCabResp') ?? '', 'Resultado');
  const [codigo, vencimiento] = [textoDe(detalle, 'CAE'), textoDe(detalle, 'CAEFchVto')];
  if (resultado === 'A' && codigo && vencimiento) {
    return { aprobado: true, codigo, vencimiento: fechaConGuiones(vencimiento) };
  }
  if (resultado === 'R') {
    const motivos = [...mensajesDe(detalle, 'Observaciones', 'Obs'), ...mensajesDe(respuesta, 'Errors', 'Err')];
    return { aprobado: false, motivo: motivos.map((motivo) => motivo.texto).join(' · ') || 'ARCA no informó el motivo.' };
  }
  return fallarConErrores(respuesta, 'la solicitud de autorización');
}

/** Solicita el CAE de un comprobante. */
export async function solicitarCae(acceso: Acceso, s: SolicitudAutorizacion): Promise<ResultadoAutorizacion> {
  const tipo = codigoDeComprobante(s.tipo, s.letra);
  const respuesta = await llamar(
    'FECAESolicitar',
    `${autenticacion(acceso, s.cuitEmisor)}<FeCAEReq>` +
      `<FeCabReq><CantReg>1</CantReg><PtoVta>${s.puntoVenta}</PtoVta><CbteTipo>${tipo}</CbteTipo></FeCabReq>` +
      `<FeDetReq>${detalleDe(s)}</FeDetReq></FeCAEReq>`,
  );
  return resultadoDe(respuesta);
}
