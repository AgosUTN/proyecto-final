import { LockMode, NotFoundError, type FilterQuery } from '@mikro-orm/mysql';
import { CondicionIva } from '../../shared/condicion-iva';
import { em } from '../../shared/db/orm';
import { direccionEnUnaLinea } from '../../shared/direccion';
import { diaEnArgentina } from '../../shared/fecha';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { escaparLike, paginar } from '../../shared/http/paginacion';
import { archivosService } from '../archivos/archivos.service';
import {
  ArcaNoDisponible,
  type ComprobanteRegistrado,
  type ResultadoAutorizacion,
  type SolicitudAutorizacion,
} from '../arca/arca';
import { documentoDelReceptor } from '../arca/codigos';
import { arcaService } from '../arca/arca.service';
import type { DatosFiscalesCompletos } from '../datos-fiscales/datos-fiscales.service';
import { datosFiscalesService } from '../datos-fiscales/datos-fiscales.service';
import { EstadoLineaVenta } from '../ventas/linea-venta.entity';
import { EstadoFacturacion, EstadoVenta, lineasDe, Venta } from '../ventas/venta.entity';
import { ventasService } from '../ventas/ventas.service';
import { Comprobante, LetraComprobante, TipoAutorizacion, TipoComprobante } from './comprobante.entity';
import { alicuotasDe } from './comprobantes.alicuotas';
import { ERRORES } from './comprobantes.errors';
import { generarPdf } from './comprobantes.pdf';
import { comprobanteOriginalDe, notasDe, saldoDe } from './notas-credito.reglas';
import { notasCreditoService } from './notas-credito.service';
import { FormatoDeArchivo, type ComprobantePaginaDto, type FacturaAltaDto, type FacturaLoteDto } from './comprobantes.schemas';
import { denominacionDeComprobante } from './numero-comprobante';

const POBLAR_FILA = ['venta', 'comprobanteOriginal', 'notas'] as const;
/** Relaciones que necesita el PDF de un comprobante. */
const POBLAR_PDF = [
  'comprobanteOriginal',
  'notaCredito.lineas.lineaVenta.variante.producto',
  'venta',
  'venta.canal',
  'venta.medioPago',
  'venta.vendedor',
  'venta.clienteMayorista',
  'venta.lineas',
  'venta.lineas.variante',
  'venta.lineas.variante.producto',
] as const;

/** Estados en los que una venta puede facturarse: con el cobro confirmado y sin devoluciones ni cancelación. */
const ESTADOS_FACTURABLES: readonly EstadoVenta[] = [EstadoVenta.COMPLETADA, EstadoVenta.ENTREGADA];

/** Receptores que llevan factura A de un negocio responsable inscripto. */
const RECEPTORES_DE_FACTURA_A: readonly CondicionIva[] = [CondicionIva.RESPONSABLE_INSCRIPTO, CondicionIva.MONOTRIBUTISTA];

/** Importes de un comprobante, en centavos. */
interface Importes {
  importeNeto: number;
  importeExento: number;
  importeIva: number;
  importeTotal: number;
}

export interface ArchivoDeComprobante {
  contenido: Buffer;
  tipo: string;
  /** `false` en un comprobante pendiente de autorización: su archivo cambia cuando ARCA lo autoriza. */
  definitivo: boolean;
  /** Nombre sugerido para la descarga: `factura-b-00001-00000012.pdf`. */
  nombre: string;
}

/**
 * Letra de una factura según la condición frente al IVA del negocio y la del receptor (decisiones de implementación,
 * COMPROBANTE): A de un responsable inscripto a otro responsable inscripto o a un monotributista; B a los demás; C si
 * el negocio es monotributista o exento.
 */
export function letraDeFactura(negocio: CondicionIva, receptor: CondicionIva | null | undefined): LetraComprobante {
  if (negocio !== CondicionIva.RESPONSABLE_INSCRIPTO) return LetraComprobante.C;
  return receptor && RECEPTORES_DE_FACTURA_A.includes(receptor) ? LetraComprobante.A : LetraComprobante.B;
}

/** Domicilio comercial del receptor: el informado en la venta o, en una venta mayorista anterior, el del cliente. */
function domicilioDelReceptor(venta: Venta): string | null {
  const fiscal = venta.clienteMayorista?.direccionFiscal;
  return venta.domicilioReceptor ?? (fiscal ? direccionEnUnaLinea(fiscal).slice(0, 255) : null);
}

/**
 * RNS-CMP-04: importes del comprobante original de una venta. El total y el IVA son los de la venta; el importe exento
 * es el de las líneas con alícuota 0 y el neto, el resto. Requiere las líneas cargadas.
 */
function importesDe(venta: Venta): Importes {
  const importeExento = lineasDe(venta)
    .filter((linea) => linea.alicuotaIva === 0 && linea.estado === EstadoLineaVenta.VIGENTE)
    .reduce((total, linea) => total + linea.subtotal, 0);
  return {
    importeNeto: venta.totalNeto - venta.totalImpuestos - importeExento,
    importeExento,
    importeIva: venta.totalImpuestos,
    importeTotal: venta.totalNeto,
  };
}

/** Datos fiscales del negocio, bloqueados hasta el fin de la transacción: ordena la numeración (RNS-CMP-07). */
async function fiscalesBloqueados(): Promise<DatosFiscalesCompletos> {
  const fiscales = await datosFiscalesService.obtenerCompletos();
  await em().lock(fiscales, LockMode.PESSIMISTIC_WRITE);
  return fiscales;
}

/**
 * Registra un comprobante con el número siguiente de su punto de venta, tipo y letra (RNS-CMP-07). La numeración no
 * tiene saltos ni repetidos porque toda emisión bloquea antes los datos fiscales (`fiscalesBloqueados`).
 */
async function emitir(
  venta: Venta,
  fiscales: DatosFiscalesCompletos,
  datos: { tipo: TipoComprobante; letra: LetraComprobante; original?: Comprobante } & Importes,
): Promise<Comprobante> {
  const { tipo, letra, original, ...importes } = datos;
  // Lectura con bloqueo: ve el último número confirmado, no el de la foto con la que empezó la transacción
  const ultimo = await em().findOne(
    Comprobante,
    { puntoVenta: fiscales.puntoVenta, tipo, letra },
    { orderBy: { numero: 'desc' }, lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
  );
  const comprobante = em().create(Comprobante, {
    venta,
    comprobanteOriginal: original ?? null,
    tipo,
    letra,
    // RNS-CMP-05
    cuitEmisor: fiscales.cuit,
    puntoVenta: fiscales.puntoVenta,
    numero: (ultimo?.numero ?? 0) + 1,
    ...importes,
    cuitReceptor: venta.cuitReceptor ?? null,
    razonSocialReceptor: venta.razonSocialReceptor ?? null,
    condicionIvaReceptor: venta.condicionIvaReceptor ?? null,
    tipoDocumentoReceptor: venta.tipoDocumentoReceptor ?? null,
    numeroDocumentoReceptor: venta.numeroDocumentoReceptor ?? null,
    domicilioReceptor: domicilioDelReceptor(venta),
    // RNS-CMP-06: el ticket y sus notas no llevan autorización; las facturas y sus notas quedan pendientes hasta
    // que ARCA las autoriza (`autorizarAlEmitir`)
    tipoAutorizacion: letra === LetraComprobante.NO_APLICA ? null : TipoAutorizacion.SIN_AUTORIZACION,
  });
  await em().flush();
  return comprobante;
}

/** Largo máximo del motivo de rechazo que se conserva. */
const LARGO_DEL_MOTIVO = 500;

/** RNS-CMP-06: ARCA autoriza las facturas y sus notas. El ticket y sus notas no llevan autorización. */
const llevaAutorizacion = (c: Comprobante) => c.letra !== LetraComprobante.NO_APLICA;

/** Comprobante que ARCA todavía no autorizó. */
const estaPendiente = (c: Comprobante) =>
  llevaAutorizacion(c) && c.tipoAutorizacion === TipoAutorizacion.SIN_AUTORIZACION;

/** Datos del comprobante para solicitar su autorización, con la fecha con la que se lo presenta. */
async function solicitudDe(c: Comprobante, fecha: string): Promise<SolicitudAutorizacion> {
  await em().populate(c, ['venta.lineas', 'comprobanteOriginal', 'notaCredito.lineas.lineaVenta']);
  const original = c.comprobanteOriginal;
  return {
    cuitEmisor: c.cuitEmisor,
    puntoVenta: c.puntoVenta,
    tipo: c.tipo,
    letra: c.letra,
    numero: c.numero,
    fecha,
    importeNeto: c.importeNeto,
    importeExento: c.importeExento,
    importeIva: c.importeIva,
    importeTotal: c.importeTotal,
    alicuotas: alicuotasDe(c),
    receptor: {
      cuit: c.cuitReceptor ?? null,
      tipoDocumento: c.tipoDocumentoReceptor ?? null,
      numeroDocumento: c.numeroDocumentoReceptor ?? null,
      condicionIva: c.condicionIvaReceptor ?? CondicionIva.CONSUMIDOR_FINAL,
    },
    asociado: original
      ? {
          tipo: original.tipo,
          letra: original.letra,
          puntoVenta: original.puntoVenta,
          numero: original.numero,
          fecha: diaEnArgentina(original.fechaEmision),
        }
      : null,
  };
}

/** Descarta el archivo guardado de un comprobante, para que se genere de nuevo con sus datos actuales. */
async function descartarArchivo(c: Comprobante): Promise<void> {
  if (!c.archivoPdf) return;
  await archivosService.eliminar(c.archivoPdf);
  c.archivoPdf = null;
}

/** Indica si lo que ARCA tiene autorizado con la numeración de un comprobante es él: mismo importe y mismo receptor. */
function esElMismo(c: Comprobante, registrado: ComprobanteRegistrado): boolean {
  const receptor = documentoDelReceptor({
    cuit: c.cuitReceptor ?? null,
    tipoDocumento: c.tipoDocumentoReceptor ?? null,
    numeroDocumento: c.numeroDocumentoReceptor ?? null,
  });
  return registrado.importeTotal === c.importeTotal && BigInt(registrado.documento || '0') === BigInt(receptor.numero);
}

/** Deja en el comprobante la autorización que otorgó ARCA. */
async function registrarAutorizacion(c: Comprobante, autorizacion: ResultadoAutorizacion & { aprobado: true }) {
  c.tipoAutorizacion = TipoAutorizacion.CAE;
  c.codigoAutorizacion = autorizacion.codigo;
  c.fechaVencimientoAutorizacion = autorizacion.vencimiento;
  c.motivoRechazoAutorizacion = null;
  await descartarArchivo(c);
  await em().flush();
}

/**
 * ARCA autoriza cada numeración en orden y una nota, después de su comprobante original. Indica si el comprobante
 * tiene delante otro pendiente: en ese caso no se presenta hasta que se autorice aquel.
 */
async function esperaAOtro(c: Comprobante): Promise<boolean> {
  if (c.comprobanteOriginal && estaPendiente(c.comprobanteOriginal)) return true;
  const anteriores = await em().count(Comprobante, {
    puntoVenta: c.puntoVenta,
    tipo: c.tipo,
    letra: c.letra,
    numero: { $lt: c.numero },
    tipoAutorizacion: TipoAutorizacion.SIN_AUTORIZACION,
  });
  return anteriores > 0;
}

/**
 * Solicita a ARCA la autorización de una factura o de una nota recién emitida, dentro de la transacción que la emite
 * (decisiones de implementación, COMPROBANTE):
 * - Si ARCA la autoriza, queda con su CAE.
 * - Si ARCA no responde, o si hay un comprobante anterior pendiente, queda pendiente (`SIN_AUTORIZACION`).
 * - Si ARCA la rechaza, el comprobante no se emite: la operación se revierte y el error informa el motivo.
 */
async function autorizarAlEmitir(c: Comprobante): Promise<void> {
  if (!llevaAutorizacion(c) || (await esperaAOtro(c))) return;
  let resultado: ResultadoAutorizacion;
  try {
    resultado = await arcaService.autorizar(await solicitudDe(c, diaEnArgentina(c.fechaEmision)));
  } catch (error) {
    if (error instanceof ArcaNoDisponible) return;
    throw error;
  }
  if (!resultado.aprobado) throw new ApiError(ERRORES.AUTORIZACION_RECHAZADA, { detalle: resultado.motivo });
  await registrarAutorizacion(c, resultado);
}

/**
 * Solicita la autorización de un comprobante pendiente, en su propia transacción. Bloquea los datos fiscales, como
 * toda emisión, para que ARCA reciba las solicitudes en el orden de la numeración. Un comprobante que se autoriza un
 * día posterior al de su emisión toma ese día como fecha de emisión: ARCA no admite fechas anteriores a la del último
 * comprobante autorizado. Un rechazo queda guardado en el comprobante.
 */
async function autorizarPendiente(id: number): Promise<void> {
  const rechazo = await em().transactional(async () => {
    await fiscalesBloqueados();
    const c = await em().findOneOrFail(Comprobante, { id }, { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true });
    if (!estaPendiente(c)) return null;
    const hoy = diaEnArgentina();
    let resultado: ResultadoAutorizacion;
    try {
      resultado = await arcaService.autorizar(await solicitudDe(c, hoy));
    } catch (error) {
      if (error instanceof ArcaNoDisponible) throw new ApiError(ERRORES.ARCA_NO_DISPONIBLE);
      throw error;
    }
    if (!resultado.aprobado) {
      c.motivoRechazoAutorizacion = resultado.motivo.slice(0, LARGO_DEL_MOTIVO);
      await em().flush();
      return resultado.motivo;
    }
    if (diaEnArgentina(c.fechaEmision) !== hoy) c.fechaEmision = new Date();
    await registrarAutorizacion(c, resultado);
    return null;
  });
  if (rechazo !== null) throw new ApiError(ERRORES.AUTORIZACION_RECHAZADA, { detalle: rechazo });
}

/**
 * Autoriza, en el orden de su numeración, los comprobantes pendientes hasta el indicado. Antes de una nota autoriza su
 * comprobante original, con los pendientes que este tenga delante.
 */
async function autorizarEnOrden(hasta: Comprobante, vistos = new Set<number>()): Promise<void> {
  const pendientes = await em().find(
    Comprobante,
    {
      puntoVenta: hasta.puntoVenta,
      tipo: hasta.tipo,
      letra: hasta.letra,
      numero: { $lte: hasta.numero },
      tipoAutorizacion: TipoAutorizacion.SIN_AUTORIZACION,
    },
    { orderBy: { numero: 'asc' }, populate: ['comprobanteOriginal'], refresh: true },
  );
  for (const pendiente of pendientes) {
    if (vistos.has(pendiente.id)) continue;
    vistos.add(pendiente.id);
    const original = pendiente.comprobanteOriginal;
    if (original && estaPendiente(original)) await autorizarEnOrden(original, vistos);
    await autorizarPendiente(pendiente.id);
  }
}

/**
 * Emite la factura de una venta en su transacción y devuelve su id. La autorización de ARCA es el último paso: si la
 * rechaza, la emisión se revierte (decisiones de implementación, COMPROBANTE).
 */
async function emitirFactura(dto: FacturaAltaDto): Promise<number> {
  return em().transactional(async () => {
    const venta = await em().findOneOrFail(
      Venta,
      { id: dto.ventaId },
      { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
    );
    await em().populate(venta, ['lineas', 'clienteMayorista'], { refresh: true });
    if (!ESTADOS_FACTURABLES.includes(venta.estado)) throw new ApiError(ERRORES.VENTA_NO_FACTURABLE);
    if (venta.estadoFacturacion === EstadoFacturacion.FACTURADA) throw new ApiError(ERRORES.VENTA_YA_FACTURADA);
    // La nota sobre el ticket ya modificó el importe de la venta, que la factura no podría documentar
    if ((await em().count(Comprobante, { venta, tipo: TipoComprobante.NOTA_CREDITO })) > 0) {
      throw new ApiError(ERRORES.VENTA_CON_NOTAS);
    }
    if (dto.receptor) await ventasService.definirReceptor(venta, dto.receptor);

    const fiscales = await fiscalesBloqueados();
    const letra = letraDeFactura(fiscales.condicionIva, venta.condicionIvaReceptor);
    // RNS-CMP-05 y RG 1415: la letra A requiere el CUIT, la razón social, la condición frente al IVA y el domicilio
    if (
      letra === LetraComprobante.A &&
      !(venta.cuitReceptor && venta.razonSocialReceptor && domicilioDelReceptor(venta))
    ) {
      throw new ApiError(ERRORES.RECEPTOR_INCOMPLETO);
    }
    // Desde el importe que fija ARCA, la factura B o C identifica al comprador
    if (
      letra !== LetraComprobante.A &&
      venta.totalNeto >= fiscales.montoIdentificacionConsumidorFinal &&
      !venta.cuitReceptor &&
      !venta.numeroDocumentoReceptor
    ) {
      throw new ApiError(ERRORES.RECEPTOR_SIN_IDENTIFICAR);
    }

    const factura = await emitir(venta, fiscales, { tipo: TipoComprobante.FACTURA, letra, ...importesDe(venta) });
    await ventasService.marcarFacturada(venta);
    // Último paso de la transacción: si ARCA autoriza, lo que resta es confirmarla
    await autorizarAlEmitir(factura);
    return factura.id;
  });
}

/** Comprobantes (RNS-CMP-01 a 07): ticket, factura y nota de crédito de una venta, con su archivo PDF. */
export const comprobantesService = {
  listar(query: ComprobantePaginaDto) {
    const where: FilterQuery<Comprobante> = {};
    if (query.tipo !== undefined) where.tipo = query.tipo;
    if (query.letra !== undefined) where.letra = query.letra;
    if (query.tipoAutorizacion !== undefined) where.tipoAutorizacion = query.tipoAutorizacion;
    if (query.ventaId !== undefined) where.venta = query.ventaId;
    if (query.desde || query.hasta) {
      where.fechaEmision = {
        ...(query.desde && { $gte: query.desde }),
        ...(query.hasta && { $lt: query.hasta }),
      };
    }
    if (query.q) {
      const patron = `%${escaparLike(query.q)}%`;
      // «00001-00000012», «12»: número del comprobante; «V-00412»: número de la venta
      const completo = /^(\d{1,5})-(\d{1,8})$/.exec(query.q);
      const numero = /^0*(\d{1,9})$/.exec(query.q);
      const venta = /^v-?0*(\d{1,15})$/i.exec(query.q);
      where.$or = [
        ...(completo ? [{ puntoVenta: Number(completo[1]), numero: Number(completo[2]) }] : []),
        ...(numero ? [{ numero: Number(numero[1]) }] : []),
        ...(venta ? [{ venta: Number(venta[1]) }] : []),
        { razonSocialReceptor: { $like: patron } },
        { cuitReceptor: { $like: `%${escaparLike(query.q.replace(/-/g, ''))}%` } },
      ];
    }
    return paginar(em(), Comprobante, query, {
      where,
      populate: [...POBLAR_FILA],
      ordenes: {
        fecha: (direccion) => ({ fechaEmision: direccion }),
        total: (direccion) => ({ importeTotal: direccion }),
      },
    });
  },

  /**
   * RNS-VENTA-04: emite el ticket de una venta completada, por su total (RNS-CMP-04). Si la venta ya lo tiene, no emite
   * otro. Se ejecuta dentro de la transacción que completa la venta.
   */
  async emitirTicket(ventaId: number): Promise<Comprobante> {
    const venta = await em().findOneOrFail(Venta, { id: ventaId }, { populate: ['lineas', 'comprobantes'] });
    const existente = venta.comprobantes.getItems().find((c) => c.tipo === TipoComprobante.TICKET);
    if (existente) return existente;
    const fiscales = await fiscalesBloqueados();
    return emitir(venta, fiscales, {
      tipo: TipoComprobante.TICKET,
      letra: LetraComprobante.NO_APLICA,
      ...importesDe(venta),
    });
  },

  /**
   * Corrige el ticket de una venta que se editó: conserva su número y su fecha de emisión, toma los importes y el
   * receptor de la venta y descarta su archivo, que se genera de nuevo con la fecha de la corrección. Una venta pendiente
   * no tiene ticket. Se ejecuta dentro de la transacción de la edición.
   */
  async corregirTicket(ventaId: number): Promise<void> {
    const ticket = await em().findOne(
      Comprobante,
      { venta: ventaId, tipo: TipoComprobante.TICKET },
      { populate: ['venta', 'venta.lineas'] },
    );
    if (!ticket) return;
    const { venta } = ticket;
    Object.assign(ticket, importesDe(venta));
    ticket.cuitReceptor = venta.cuitReceptor ?? null;
    ticket.razonSocialReceptor = venta.razonSocialReceptor ?? null;
    ticket.condicionIvaReceptor = venta.condicionIvaReceptor ?? null;
    ticket.tipoDocumentoReceptor = venta.tipoDocumentoReceptor ?? null;
    ticket.numeroDocumentoReceptor = venta.numeroDocumentoReceptor ?? null;
    ticket.domicilioReceptor = domicilioDelReceptor(venta);
    ticket.fechaCorreccion = new Date();
    await descartarArchivo(ticket);
    await em().flush();
  },

  /**
   * Emite la factura de una venta completada o entregada que todavía no la tiene: en el acto, más adelante o a pedido
   * del cliente (decisiones de implementación, VENTA). La letra sale de la condición del negocio y la del receptor.
   */
  async facturar(dto: FacturaAltaDto): Promise<Comprobante> {
    let id: number;
    try {
      id = await emitirFactura(dto);
    } catch (error) {
      // El rechazo de ARCA revierte la emisión: su motivo queda en la venta, en una transacción propia
      if (error instanceof ApiError && error.code === ERRORES.AUTORIZACION_RECHAZADA.code && error.detalle) {
        const motivo = error.detalle;
        await em().transactional(() => ventasService.registrarRechazoDeFactura(dto.ventaId, motivo));
      }
      throw error;
    }
    return em().findOneOrFail(Comprobante, { id }, { populate: [...POBLAR_FILA], refresh: true });
  },

  /**
   * Factura varias ventas en una misma operación, cada una en su transacción: las que no pueden facturarse se informan
   * con su motivo y no impiden facturar las demás.
   */
  async facturarLote(dto: FacturaLoteDto) {
    const emitidos: Comprobante[] = [];
    const rechazadas: { ventaId: number; code: string; mensaje: string; detalle: string | null }[] = [];
    for (const ventaId of dto.ventaIds) {
      try {
        emitidos.push(await comprobantesService.facturar({ ventaId }));
      } catch (error) {
        const motivo = error instanceof NotFoundError ? new ApiError(ERRORES_GENERALES.NO_ENCONTRADO) : error;
        if (!(motivo instanceof ApiError)) throw error;
        rechazadas.push({ ventaId, code: motivo.code, mensaje: motivo.message, detalle: motivo.detalle ?? null });
      }
    }
    return { emitidos, rechazadas };
  },

  /** Lo que resta acreditar del comprobante original de una venta, en centavos; 0 si no tiene comprobantes. */
  async saldoPorAcreditar(ventaId: number): Promise<number> {
    const comprobantes = await em().find(Comprobante, { venta: ventaId }, { orderBy: { id: 'asc' }, refresh: true });
    const original = comprobanteOriginalDe(comprobantes);
    return original ? saldoDe(original, comprobantes) : 0;
  },

  /**
   * Emite la nota de crédito por el saldo del comprobante original de una venta, al cancelarla (RNS-VENTA-16), o por un
   * importe menor, en centavos, con sus componentes en proporción a los del original.
   */
  async emitirNotaDeCredito(ventaId: number, importeTotal?: number): Promise<Comprobante> {
    return em().transactional(async () => {
      const venta = await em().findOneOrFail(Venta, { id: ventaId }, { lockMode: LockMode.PESSIMISTIC_WRITE });
      const total = importeTotal ?? (await comprobantesService.saldoPorAcreditar(ventaId));
      return comprobantesService.emitirNotaParcial(venta, total, null);
    });
  },

  /**
   * Emite una nota de crédito de una venta bloqueada (RNS-CMP-02): referencia su factura o, si no la tiene, su ticket, y
   * lleva la misma letra. La suma de las notas no supera el total del comprobante original. Sus componentes son los
   * indicados o, sin ellos, proporcionales a los del original; la nota que completa el saldo lleva lo que resta de cada
   * uno. `antesDeAutorizar` registra lo que la nota acredita, que ARCA recibe por alícuota.
   */
  async emitirNotaParcial(
    venta: Venta,
    total: number,
    componentes: Importes | null,
    antesDeAutorizar?: (nota: Comprobante) => Promise<void>,
  ): Promise<Comprobante> {
    return em().transactional(async () => {
      const comprobantes = await em().find(Comprobante, { venta }, { orderBy: { id: 'asc' }, refresh: true });
      const original = comprobanteOriginalDe(comprobantes);
      if (!original) throw new ApiError(ERRORES.SIN_COMPROBANTE_ORIGINAL);

      const notas = notasDe(original, comprobantes);
      const acreditado = (campo: keyof Importes) => notas.reduce((suma, nota) => suma + nota[campo], 0);
      const saldo = saldoDe(original, comprobantes);
      if (total <= 0 || total > saldo) throw new ApiError(ERRORES.NOTA_EXCEDE_ORIGINAL);

      let importes: Importes;
      if (total === saldo) {
        // Lo que queda del original, componente por componente, para que las notas sumen exactamente su importe
        importes = {
          importeNeto: original.importeNeto - acreditado('importeNeto'),
          importeExento: original.importeExento - acreditado('importeExento'),
          importeIva: original.importeIva - acreditado('importeIva'),
          importeTotal: total,
        };
      } else if (componentes) {
        importes = componentes;
      } else {
        const proporcion = (componente: number) => Math.round((componente * total) / original.importeTotal);
        const importeIva = proporcion(original.importeIva);
        const importeExento = proporcion(original.importeExento);
        importes = { importeNeto: total - importeIva - importeExento, importeExento, importeIva, importeTotal: total };
      }

      const fiscales = await fiscalesBloqueados();
      const nota = await emitir(venta, fiscales, {
        tipo: TipoComprobante.NOTA_CREDITO,
        letra: original.letra,
        original,
        ...importes,
      });
      await antesDeAutorizar?.(nota);
      await autorizarAlEmitir(nota);
      return nota;
    });
  },

  /** Comprobante con los datos de su fila. */
  obtenerFila(id: number): Promise<Comprobante> {
    return em().findOneOrFail(Comprobante, { id }, { populate: [...POBLAR_FILA], refresh: true });
  },

  /**
   * Solicita a ARCA la autorización de una factura o de una nota pendiente, con los comprobantes pendientes que deben
   * autorizarse antes (RNS-CMP-06 y 07). Si ya está autorizada, la devuelve sin cambios.
   */
  async autorizar(id: number): Promise<Comprobante> {
    const comprobante = await em().findOneOrFail(Comprobante, { id });
    if (!llevaAutorizacion(comprobante)) throw new ApiError(ERRORES.NO_REQUIERE_AUTORIZACION);
    await autorizarEnOrden(comprobante);
    return em().findOneOrFail(Comprobante, { id }, { populate: [...POBLAR_FILA], refresh: true });
  },

  /**
   * Anula una factura o una nota que ARCA no autorizó (decisiones de implementación, COMPROBANTE). Antes consulta a ARCA
   * su numeración, por si la autorizó en una solicitud cuya respuesta se perdió: si es este mismo comprobante, registra
   * su CAE y no lo anula; si es otro, no lo anula. Como ARCA no lo registró, el comprobante se elimina con su archivo y
   * los pendientes posteriores de su numeración toman el número anterior, para que ARCA los reciba seguidos. La venta
   * de una factura anulada vuelve a PENDIENTE_FACTURACION, y lo que acreditó una nota parcial se deja sin efecto.
   */
  async anular(id: number): Promise<void> {
    const autorizadoEnArca = await em().transactional(async () => {
      await fiscalesBloqueados();
      const c = await em().findOneOrFail(
        Comprobante,
        { id },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true, populate: ['venta'] },
      );
      if (!estaPendiente(c)) throw new ApiError(ERRORES.NO_ANULABLE);
      if ((await em().count(Comprobante, { comprobanteOriginal: c })) > 0) throw new ApiError(ERRORES.CON_NOTAS);

      let registrado: ComprobanteRegistrado | null;
      try {
        registrado = await arcaService.consultar(c);
      } catch (error) {
        if (error instanceof ArcaNoDisponible) throw new ApiError(ERRORES.CONSULTA_NO_DISPONIBLE);
        throw error;
      }
      if (registrado) {
        if (!esElMismo(c, registrado)) throw new ApiError(ERRORES.NUMERO_EN_CONFLICTO);
        const { codigo, vencimiento } = registrado;
        await registrarAutorizacion(c, { aprobado: true, codigo, vencimiento });
        return true;
      }

      // Por el orden de autorización, los posteriores de su numeración también están pendientes
      const posteriores = await em().find(
        Comprobante,
        { puntoVenta: c.puntoVenta, tipo: c.tipo, letra: c.letra, numero: { $gt: c.numero } },
        { orderBy: { numero: 'asc' }, lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      );
      if (posteriores.some((p) => !estaPendiente(p))) throw new ApiError(ERRORES.NUMERO_EN_CONFLICTO);

      if (c.tipo === TipoComprobante.FACTURA) await ventasService.marcarPendienteDeFacturacion(c.venta);
      if (c.tipo === TipoComprobante.NOTA_CREDITO) await notasCreditoService.deshacer(c);
      let numero = c.numero;
      await descartarArchivo(c);
      em().remove(c);
      await em().flush();
      // De a uno y en orden ascendente, para no repetir un número mientras se renumera
      for (const posterior of posteriores) {
        posterior.numero = numero++;
        await descartarArchivo(posterior);
        await em().flush();
      }
      return false;
    });
    if (autorizadoEnArca) throw new ApiError(ERRORES.YA_AUTORIZADO);
  },

  /**
   * Emite de nuevo la nota de crédito por el saldo de una venta cancelada, después de anular la que se emitió al
   * cancelarla (decisiones de implementación, COMPROBANTE).
   */
  async emitirNotaDeCancelacion(ventaId: number): Promise<Comprobante> {
    const venta = await em().findOneOrFail(Venta, { id: ventaId }, { refresh: true });
    if (venta.estado !== EstadoVenta.CANCELADA) throw new ApiError(ERRORES.VENTA_NO_CANCELADA);
    let nota: Comprobante;
    try {
      nota = await comprobantesService.emitirNotaDeCredito(ventaId);
    } catch (error) {
      if (error instanceof ApiError && error.code === ERRORES.NOTA_EXCEDE_ORIGINAL.code) {
        throw new ApiError(ERRORES.SIN_SALDO);
      }
      throw error;
    }
    return em().findOneOrFail(Comprobante, { id: nota.id }, { populate: [...POBLAR_FILA], refresh: true });
  },

  /**
   * Archivo PDF de un comprobante. Se genera la primera vez que se pide y queda guardado en el almacenamiento de
   * archivos (convenciones, sección 7.6): las descargas siguientes devuelven el mismo archivo.
   */
  async obtenerArchivo(id: number, formato?: FormatoDeArchivo): Promise<ArchivoDeComprobante> {
    return em().transactional(async () => {
      const comprobante = await em().findOneOrFail(Comprobante, { id }, { lockMode: LockMode.PESSIMISTIC_WRITE });
      const nombre = `${denominacionDeComprobante(comprobante).toLowerCase().replace(/\s+/g, '-').replace('é', 'e')}.pdf`;
      const definitivo = !estaPendiente(comprobante);
      // La tira de una factura se genera en cada pedido: el archivo guardado es su hoja A4
      const enTira = formato === FormatoDeArchivo.TIRA && comprobante.tipo === TipoComprobante.FACTURA;
      if (comprobante.archivoPdf && !enTira) {
        const guardado = await archivosService.obtener(comprobante.archivoPdf);
        if (guardado) return { ...guardado, nombre, definitivo };
      }

      await em().populate(comprobante, [...POBLAR_PDF]);
      const fiscales = await datosFiscalesService.obtener();
      if (!fiscales.razonSocial) throw new ApiError(ERRORES.ARCHIVO_NO_DISPONIBLE);
      const contenido = await generarPdf(
        comprobante,
        {
          razonSocial: fiscales.razonSocial,
          condicionIva: fiscales.condicionIva,
          domicilioComercial: fiscales.domicilioComercial ?? null,
          ingresosBrutos: fiscales.ingresosBrutos ?? null,
          inicioActividades: fiscales.inicioActividades ?? null,
          autorizacionDePrueba: arcaService.dePrueba,
        },
        enTira,
      );
      if (enTira) return { contenido, tipo: 'application/pdf', nombre, definitivo: false };
      // Sin los datos del negocio que exige una factura, su archivo se genera en cada pedido hasta que se completen
      const faltanDatos = !fiscales.domicilioComercial || !fiscales.ingresosBrutos || !fiscales.inicioActividades;
      if (comprobante.tipo !== TipoComprobante.TICKET && faltanDatos) {
        return { contenido, tipo: 'application/pdf', nombre, definitivo: false };
      }
      const { clave } = await archivosService.guardar(contenido, 'application/pdf');
      comprobante.archivoPdf = clave;
      await em().flush();
      return { contenido, tipo: 'application/pdf', nombre, definitivo };
    });
  },
};
