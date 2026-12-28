import { centavosAMonto } from '../../shared/dinero';
import { numeroDeVenta } from '../ventas/numero-venta';
import { saldoDeCuota } from '../ventas/cuota.entity';
import { impedimentosDe } from '../ventas/ventas-edicion.externos';
import { arrepentimientoDe } from '../ventas/ventas.arrepentimiento';
import { cuotasPorDescontar } from '../ventas/ventas-devolucion.service';
import { TipoComprobante, type Comprobante } from './comprobante.entity';
import { alicuotaDeEnvio } from './comprobantes.alicuotas';
import type { AcreditacionDto, ComprobanteFilaDto } from './comprobantes.dto';
import { saldoDe } from './notas-credito.reglas';
import type { Acreditacion } from './notas-credito.service';
import { denominacionDeComprobante, numeroDeComprobante } from './numero-comprobante';

/** Requiere `comprobanteOriginal` cargado en las notas, y las `notas` en los demás. */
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
    saldo: c.tipo === TipoComprobante.NOTA_CREDITO ? null : centavosAMonto(saldoDe(c, c.notas.getItems())),
    tipoAutorizacion: c.tipoAutorizacion ?? null,
    codigoAutorizacion: c.codigoAutorizacion ?? null,
    fechaVencimientoAutorizacion: c.fechaVencimientoAutorizacion ?? null,
    motivoRechazoAutorizacion: c.motivoRechazoAutorizacion ?? null,
  }),

  acreditacion: (a: Acreditacion): AcreditacionDto => ({
    ventaId: a.venta.id,
    venta: numeroDeVenta(a.venta.id),
    motivo: a.motivo,
    comprobante: a.original && {
      id: a.original.id,
      tipo: a.original.tipo,
      letra: a.original.letra,
      denominacion: denominacionDeComprobante(a.original),
      fechaEmision: a.original.fechaEmision.toISOString(),
      importeTotal: centavosAMonto(a.original.importeTotal),
      importeIva: centavosAMonto(a.original.importeIva),
      cuitReceptor: a.original.cuitReceptor ?? null,
      razonSocialReceptor: a.original.razonSocialReceptor ?? null,
      tipoDocumentoReceptor: a.original.tipoDocumentoReceptor ?? null,
      numeroDocumentoReceptor: a.original.numeroDocumentoReceptor ?? null,
    },
    saldo: centavosAMonto(a.saldo),
    arrepentimiento: arrepentimientoDe(a.venta, impedimentosDe(a.venta).entregaDelPedido),
    lineas: a.lineas.map(({ linea, importe, devueltas, enTramite, importeAcreditado }) => ({
      lineaVentaId: linea.id,
      producto: linea.variante.producto.nombre,
      codigoSku: linea.variante.codigoSku,
      color: linea.variante.color ?? null,
      material: linea.variante.material ?? null,
      tamanio: linea.variante.tamanio ?? null,
      cantidad: linea.cantidad,
      devueltas,
      enTramite,
      importe: centavosAMonto(importe),
      importeAcreditado: centavosAMonto(importeAcreditado),
      alicuotaIva: linea.alicuotaIva,
    })),
    envio: {
      importe: centavosAMonto(a.envio.importe),
      acreditado: centavosAMonto(a.envio.acreditado),
      alicuotaIva: a.envio.importe > 0 ? alicuotaDeEnvio(a.venta) : 0,
    },
    formasReintegro: a.formasReintegro,
    reintegrable: a.reintegrable === null ? null : centavosAMonto(a.reintegrable),
    cuotasPendientes: cuotasPorDescontar(a.venta).map((cuota) => ({
      numeroCuota: cuota.numeroCuota,
      fechaVencimiento: cuota.fechaVencimiento,
      saldo: centavosAMonto(saldoDeCuota(cuota)),
    })),
  }),
};
