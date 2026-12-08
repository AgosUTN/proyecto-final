import { centavosAMonto } from '../../shared/dinero';
import { numeroDeVenta } from '../ventas/numero-venta';
import type { Comprobante } from './comprobante.entity';
import type { ComprobanteFilaDto } from './comprobantes.dto';
import { denominacionDeComprobante, numeroDeComprobante } from './numero-comprobante';

/** Requiere `comprobanteOriginal` cargado en las notas. */
export const ComprobanteMapper = {
  fila: (c: Comprobante): ComprobanteFilaDto => ({
    id: c.id,
    tipo: c.tipo,
    letra: c.letra,
    puntoVenta: c.puntoVenta,
    numero: c.numero,
    numeroCompleto: numeroDeComprobante(c.puntoVenta, c.numero),
    fechaEmision: c.fechaEmision.toISOString(),
    importeNeto: centavosAMonto(c.importeNeto),
    importeExento: centavosAMonto(c.importeExento),
    importeIva: centavosAMonto(c.importeIva),
    importeTotal: centavosAMonto(c.importeTotal),
    cuitReceptor: c.cuitReceptor ?? null,
    razonSocialReceptor: c.razonSocialReceptor ?? null,
    condicionIvaReceptor: c.condicionIvaReceptor ?? null,
    tipoDocumentoReceptor: c.tipoDocumentoReceptor ?? null,
    numeroDocumentoReceptor: c.numeroDocumentoReceptor ?? null,
    ventaId: c.venta.id,
    venta: numeroDeVenta(c.venta.id),
    comprobanteOriginalId: c.comprobanteOriginal?.id ?? null,
    comprobanteOriginal: c.comprobanteOriginal ? denominacionDeComprobante(c.comprobanteOriginal) : null,
    tipoAutorizacion: c.tipoAutorizacion ?? null,
    codigoAutorizacion: c.codigoAutorizacion ?? null,
    fechaVencimientoAutorizacion: c.fechaVencimientoAutorizacion ?? null,
    motivoRechazoAutorizacion: c.motivoRechazoAutorizacion ?? null,
  }),
};
