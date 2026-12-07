import { LockMode, NotFoundError, type FilterQuery } from '@mikro-orm/mysql';
import { CondicionIva } from '../../shared/condicion-iva';
import { em } from '../../shared/db/orm';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { escaparLike, paginar } from '../../shared/http/paginacion';
import { archivosService } from '../archivos/archivos.service';
import type { DatosFiscalesCompletos } from '../datos-fiscales/datos-fiscales.service';
import { datosFiscalesService } from '../datos-fiscales/datos-fiscales.service';
import { EstadoLineaVenta } from '../ventas/linea-venta.entity';
import { EstadoFacturacion, EstadoVenta, Venta } from '../ventas/venta.entity';
import { ventasService } from '../ventas/ventas.service';
import { Comprobante, LetraComprobante, TipoAutorizacion, TipoComprobante } from './comprobante.entity';
import { ERRORES } from './comprobantes.errors';
import { generarPdf } from './comprobantes.pdf';
import type { ComprobantePaginaDto, FacturaAltaDto, FacturaLoteDto } from './comprobantes.schemas';
import { denominacionDeComprobante } from './numero-comprobante';

const POBLAR_FILA = ['venta', 'comprobanteOriginal'] as const;
/** Relaciones que necesita el PDF de un comprobante. */
const POBLAR_PDF = [
  'comprobanteOriginal',
  'venta',
  'venta.canal',
  'venta.medioPago',
  'venta.vendedor',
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

/**
 * RNS-CMP-04: importes del comprobante original de una venta. El total y el IVA son los de la venta; el importe exento
 * es el de las líneas con alícuota 0 y el neto, el resto. Requiere las líneas cargadas.
 */
function importesDe(venta: Venta): Importes {
  const importeExento = venta.lineas
    .getItems()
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
    // RNS-CMP-06: el ticket y sus notas no llevan autorización; las facturas y sus notas quedan sin autorizar hasta
    // la integración con ARCA
    tipoAutorizacion: letra === LetraComprobante.NO_APLICA ? null : TipoAutorizacion.SIN_AUTORIZACION,
  });
  await em().flush();
  return comprobante;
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
   * Emite la factura de una venta completada o entregada que todavía no la tiene: en el acto, más adelante o a pedido
   * del cliente (decisiones de implementación, VENTA). La letra sale de la condición del negocio y la del receptor.
   */
  async facturar(dto: FacturaAltaDto): Promise<Comprobante> {
    const id = await em().transactional(async () => {
      const venta = await em().findOneOrFail(
        Venta,
        { id: dto.ventaId },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      );
      await em().populate(venta, ['lineas'], { refresh: true });
      if (!ESTADOS_FACTURABLES.includes(venta.estado)) throw new ApiError(ERRORES.VENTA_NO_FACTURABLE);
      if (venta.estadoFacturacion === EstadoFacturacion.FACTURADA) throw new ApiError(ERRORES.VENTA_YA_FACTURADA);
      if (dto.receptor) await ventasService.definirReceptor(venta, dto.receptor);

      const fiscales = await fiscalesBloqueados();
      const letra = letraDeFactura(fiscales.condicionIva, venta.condicionIvaReceptor);
      // RNS-CMP-05: la letra A requiere el CUIT, la razón social y la condición frente al IVA del receptor
      if (letra === LetraComprobante.A && !(venta.cuitReceptor && venta.razonSocialReceptor)) {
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
      return factura.id;
    });
    return em().findOneOrFail(Comprobante, { id }, { populate: [...POBLAR_FILA], refresh: true });
  },

  /**
   * Factura varias ventas en una misma operación, cada una en su transacción: las que no pueden facturarse se informan
   * con su motivo y no impiden facturar las demás.
   */
  async facturarLote(dto: FacturaLoteDto) {
    const emitidos: Comprobante[] = [];
    const rechazadas: { ventaId: number; code: string; mensaje: string }[] = [];
    for (const ventaId of dto.ventaIds) {
      try {
        emitidos.push(await comprobantesService.facturar({ ventaId }));
      } catch (error) {
        const motivo = error instanceof NotFoundError ? new ApiError(ERRORES_GENERALES.NO_ENCONTRADO) : error;
        if (!(motivo instanceof ApiError)) throw error;
        rechazadas.push({ ventaId, code: motivo.code, mensaje: motivo.message });
      }
    }
    return { emitidos, rechazadas };
  },

  /**
   * Emite una nota de crédito de una venta (RNS-CMP-02): referencia su factura o, si no la tiene, su ticket, y lleva la
   * misma letra. Sin importe, es por el saldo del comprobante original (cancelación de la venta); con importe, en
   * centavos, es parcial (devolución) y sus componentes son proporcionales. La suma de las notas no supera el total
   * del comprobante original.
   */
  async emitirNotaDeCredito(ventaId: number, importeTotal?: number): Promise<Comprobante> {
    return em().transactional(async () => {
      const venta = await em().findOneOrFail(Venta, { id: ventaId }, { lockMode: LockMode.PESSIMISTIC_WRITE });
      const comprobantes = await em().find(Comprobante, { venta }, { orderBy: { id: 'asc' }, refresh: true });
      const original =
        comprobantes.find((c) => c.tipo === TipoComprobante.FACTURA) ??
        comprobantes.find((c) => c.tipo === TipoComprobante.TICKET);
      if (!original) throw new ApiError(ERRORES.SIN_COMPROBANTE_ORIGINAL);

      const notas = comprobantes.filter(
        (c) => c.tipo === TipoComprobante.NOTA_CREDITO && c.comprobanteOriginal?.id === original.id,
      );
      const acreditado = (campo: keyof Importes) => notas.reduce((total, nota) => total + nota[campo], 0);
      const saldo = original.importeTotal - acreditado('importeTotal');
      const total = importeTotal ?? saldo;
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
      } else {
        const proporcion = (componente: number) => Math.round((componente * total) / original.importeTotal);
        const importeIva = proporcion(original.importeIva);
        const importeExento = proporcion(original.importeExento);
        importes = { importeNeto: total - importeIva - importeExento, importeExento, importeIva, importeTotal: total };
      }

      const fiscales = await fiscalesBloqueados();
      return emitir(venta, fiscales, {
        tipo: TipoComprobante.NOTA_CREDITO,
        letra: original.letra,
        original,
        ...importes,
      });
    });
  },

  /**
   * Archivo PDF de un comprobante. Se genera la primera vez que se pide y queda guardado en el almacenamiento de
   * archivos (convenciones, sección 7.6): las descargas siguientes devuelven el mismo archivo.
   */
  async obtenerArchivo(id: number): Promise<ArchivoDeComprobante> {
    return em().transactional(async () => {
      const comprobante = await em().findOneOrFail(Comprobante, { id }, { lockMode: LockMode.PESSIMISTIC_WRITE });
      const nombre = `${denominacionDeComprobante(comprobante).toLowerCase().replace(/\s+/g, '-').replace('é', 'e')}.pdf`;
      if (comprobante.archivoPdf) {
        const guardado = await archivosService.obtener(comprobante.archivoPdf);
        if (guardado) return { ...guardado, nombre };
      }

      await em().populate(comprobante, [...POBLAR_PDF]);
      const fiscales = await datosFiscalesService.obtener();
      if (!fiscales.razonSocial) throw new ApiError(ERRORES.ARCHIVO_NO_DISPONIBLE);
      const contenido = await generarPdf(comprobante, {
        razonSocial: fiscales.razonSocial,
        condicionIva: fiscales.condicionIva,
      });
      const { clave } = await archivosService.guardar(contenido, 'application/pdf');
      comprobante.archivoPdf = clave;
      await em().flush();
      return { contenido, tipo: 'application/pdf', nombre };
    });
  },
};
