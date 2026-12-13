import { CondicionIva, NOMBRE_TIPO_DOCUMENTO, TipoDocumento } from '@core/estados/nombres';
import { components } from '@core/http/generated/api';
import { textoDeError } from '@core/http/error-catalog';

/** Datos del receptor de una factura, como los recibe la API (contrato: `ReceptorVenta`). */
export type Receptor = components['schemas']['ReceptorVenta'];

/** Cómo se identifica al comprador: sin identificar, con su CUIT o con un documento. */
export type Identificacion = 'NINGUNA' | 'CUIT' | TipoDocumento;

/** Datos del comprador como se cargan en la pantalla (mostrador y emisión de la factura de una venta). */
export interface DatosComprador {
  condicionIva: CondicionIva;
  identificacion: Identificacion;
  numero: string;
  razonSocial: string;
  /** Domicilio comercial, para quien no es consumidor final (RG 1415). */
  domicilio: string;
}

/** Error de cada campo del comprador, con su texto. */
export interface ErroresComprador {
  identificacion?: string;
  numero?: string;
  razonSocial?: string;
  domicilio?: string;
}

export const COMPRADOR_SIN_DATOS: DatosComprador = {
  condicionIva: 'CONSUMIDOR_FINAL',
  identificacion: 'NINGUNA',
  numero: '',
  razonSocial: '',
  domicilio: '',
};

/** Condiciones frente al IVA que llevan factura A: exigen CUIT y razón social (RNS-CMP-05). */
const CONDICIONES_CON_CUIT: CondicionIva[] = ['RESPONSABLE_INSCRIPTO', 'MONOTRIBUTISTA'];

export function condicionExigeCuit(condicion: CondicionIva | null | undefined): boolean {
  return !!condicion && CONDICIONES_CON_CUIT.includes(condicion);
}

/** La factura informa el domicilio comercial de quien no es consumidor final (RG 1415). */
export function condicionExigeDomicilio(condicion: CondicionIva | null | undefined): boolean {
  return !!condicion && condicion !== 'CONSUMIDOR_FINAL';
}

/** Identificaciones que admite una condición frente al IVA: la que lleva factura A, solo el CUIT. */
export function identificacionesDe(
  condicion: CondicionIva | null | undefined,
): [Identificacion, string][] {
  return condicionExigeCuit(condicion)
    ? [['CUIT', 'CUIT']]
    : [
        ['NINGUNA', 'Sin identificar'],
        ['CUIT', 'CUIT'],
        ...(Object.entries(NOMBRE_TIPO_DOCUMENTO) as [TipoDocumento, string][]),
      ];
}

/** Receptor que se envía a la API. Un consumidor final sin identificar y sin nombre no lleva receptor. */
export function receptorDe(datos: DatosComprador): Receptor | null {
  const { condicionIva, identificacion, numero } = datos;
  const nombre = datos.razonSocial.trim();
  if (identificacion === 'NINGUNA' && !nombre && condicionIva === 'CONSUMIDOR_FINAL') return null;
  const conDocumento = identificacion !== 'NINGUNA' && identificacion !== 'CUIT';
  return {
    cuit: identificacion === 'CUIT' ? numero.replace(/\D/g, '') : null,
    razonSocial: nombre || null,
    condicionIva,
    tipoDocumento: conDocumento ? identificacion : null,
    numeroDocumento: conDocumento ? numero.trim() : null,
    domicilio: condicionExigeDomicilio(condicionIva) ? datos.domicilio.trim() || null : null,
  };
}

/** Datos de pantalla del receptor que ya tiene registrado una venta. */
export function compradorDe(receptor: Receptor): DatosComprador {
  const condicionIva = receptor.condicionIva ?? 'CONSUMIDOR_FINAL';
  if (receptor.cuit) {
    return {
      condicionIva,
      identificacion: 'CUIT',
      numero: receptor.cuit,
      razonSocial: receptor.razonSocial ?? '',
      domicilio: receptor.domicilio ?? '',
    };
  }
  return {
    condicionIva,
    identificacion: condicionExigeCuit(condicionIva)
      ? 'CUIT'
      : (receptor.tipoDocumento ?? 'NINGUNA'),
    numero: receptor.numeroDocumento ?? '',
    razonSocial: receptor.razonSocial ?? '',
    domicilio: receptor.domicilio ?? '',
  };
}

export interface ControlDeComprador {
  /** El importe exige identificar al comprador con su CUIT o su documento. */
  requiereIdentificacion: boolean;
  /** Texto del error cuando falta esa identificación. */
  textoSinIdentificar: string;
  /** Control del dígito verificador del CUIT (`shared/forms/validators/cuit`); `core` no importa `shared/forms`. */
  cuitValido: (cuit: string) => boolean;
}

/** Controla los datos del comprador antes de enviarlos. Los mismos controles los repite la API. */
export function validarComprador(
  datos: DatosComprador,
  control: ControlDeComprador,
): ErroresComprador {
  const errores: ErroresComprador = {};
  const valor = datos.numero.trim();
  if (datos.identificacion === 'NINGUNA') {
    if (control.requiereIdentificacion) errores.identificacion = control.textoSinIdentificar;
  } else if (!valor) {
    errores.numero = 'Campo obligatorio.';
  } else if (datos.identificacion === 'CUIT') {
    if (!/^\d{2}-?\d{8}-?\d$/.test(valor)) errores.numero = 'El CUIT tiene 11 dígitos.';
    else if (!control.cuitValido(valor)) {
      errores.numero = 'El dígito verificador del CUIT no es válido. Revisar el número.';
    }
  } else if (!/^[0-9A-Za-z]{1,20}$/.test(valor)) {
    errores.numero = 'Hasta 20 letras o números, sin espacios ni puntos.';
  }
  if (condicionExigeCuit(datos.condicionIva) && !datos.razonSocial.trim()) {
    errores.razonSocial = 'Campo obligatorio.';
  }
  if (condicionExigeDomicilio(datos.condicionIva) && !datos.domicilio.trim()) {
    errores.domicilio = 'Campo obligatorio.';
  }
  return errores;
}

/** Errores por campo que informa la API sobre el receptor (`receptor.cuit`, `receptor.razonSocial`…). */
export function erroresDeReceptor(campos: Record<string, string> | undefined): ErroresComprador {
  const errores: ErroresComprador = {};
  for (const [campo, codigo] of Object.entries(campos ?? {})) {
    if (campo === 'receptor.razonSocial') errores.razonSocial = textoDeCampo(codigo);
    else if (campo === 'receptor.domicilio') errores.domicilio = textoDeCampo(codigo);
    else if (campo === 'receptor.condicionIva') errores.identificacion = textoDeCampo(codigo);
    else if (campo.startsWith('receptor.')) errores.numero = textoDeCampo(codigo);
  }
  return errores;
}

/** Campo del comprador que se enfoca ante un error, en el orden en que se corrigen. */
export function campoConError(
  errores: ErroresComprador,
): 'identificacion' | 'numero' | 'razonSocial' | 'domicilio' | null {
  if (errores.identificacion) return 'identificacion';
  if (errores.numero) return 'numero';
  if (errores.razonSocial) return 'razonSocial';
  return errores.domicilio ? 'domicilio' : null;
}

function textoDeCampo(codigo: string): string {
  if (codigo === 'REQUERIDO') return 'Campo obligatorio.';
  if (codigo === 'FORMATO_INVALIDO' || codigo === 'VALOR_NO_PERMITIDO') {
    return 'El valor no tiene un formato válido.';
  }
  return textoDeError(codigo);
}
