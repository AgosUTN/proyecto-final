import { map } from 'rxjs';
import { ESTADO_COMPROBANTE_PROVEEDOR } from '@core/estados/estados';
import { formatearArs } from '@core/formatters/ars.pipe';
import { formatearCuit } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad, nombreVariante } from '@core/formatters/texto';
import { textoDeDias } from '@shared/data-access/vencimientos';
import { FuenteReferencia, buscarEnLista } from '@shared/ui';
import { Asociacion, ItemFactura, itemSuelto } from './comprobante';
import { ComprobantesProveedorApi } from './comprobantes.api';
import {
  ComprobanteFilaDto,
  CondicionPagoDto,
  LineaComprobanteDto,
  OrdenPorFacturarDto,
  ProveedorReferencia,
  RemitoPorFacturarDto,
  VarianteElegibleDto,
} from './models/comprobante.dto';

const fecha = new FechaPipe();

/** Proveedores del comprobante: activos en una factura y todos en una nota de crédito. */
export function fuenteProveedores(
  api: ComprobantesProveedorApi,
  incluirInactivos: () => boolean,
): FuenteReferencia<ProveedorReferencia> {
  const cuit = (p: ProveedorReferencia) => (p.cuit ? formatearCuit(p.cuit) : null);
  return {
    nombre: { singular: 'proveedor', plural: 'proveedores' },
    clave: (p) => p.id,
    etiqueta: (p) => p.razonSocial,
    codigo: cuit,
    columnas: [
      {
        clave: 'razonSocial',
        encabezado: 'Razón social',
        principal: true,
        valor: (p) => p.razonSocial,
      },
      { clave: 'cuit', encabezado: 'CUIT', valor: cuit },
    ],
    buscar: (consulta) => api.buscarProveedores(consulta, incluirInactivos()),
    paginada: true,
    ficha: 'proveedor',
  };
}

/** Órdenes con líneas por facturar: de bienes que todavía no llegaron o de servicios. */
export function fuenteOrdenes(
  api: ComprobantesProveedorApi,
  proveedorId: () => number,
): FuenteReferencia<OrdenPorFacturarDto> {
  return {
    nombre: { singular: 'orden de compra', plural: 'órdenes de compra', femenino: true },
    clave: (o) => o.id,
    etiqueta: (o) => o.numeroOrden,
    codigo: (o) => `Emitida el ${fecha.transform(o.fechaEmision)}`,
    columnas: [
      { clave: 'numero', encabezado: 'Número', principal: true, valor: (o) => o.numeroOrden },
      { clave: 'emision', encabezado: 'Emisión', valor: (o) => fecha.transform(o.fechaEmision) },
      {
        clave: 'tipo',
        encabezado: 'Tipo',
        valor: (o) => (o.tipo === 'SERVICIO' ? 'Servicios' : 'Bienes'),
      },
      {
        clave: 'lineas',
        encabezado: 'Por facturar',
        alinear: 'fin',
        valor: (o) => cantidad(o.lineas.filter((l) => l.pendiente > 0).length, 'línea', 'líneas'),
      },
    ],
    buscar: (consulta) => api.buscarOrdenes(consulta, proveedorId()),
    paginada: true,
    descripcion: 'Órdenes de compra del proveedor con líneas por facturar.',
    ficha: 'orden-compra',
  };
}

/** Remitos con mercadería que ninguna factura cubre. */
export function fuenteRemitos(
  api: ComprobantesProveedorApi,
  proveedorId: () => number,
): FuenteReferencia<RemitoPorFacturarDto> {
  const ordenes = (r: RemitoPorFacturarDto) =>
    r.ordenes.map((o) => o.numeroOrden).join(', ') || 'Sin orden';
  return {
    nombre: { singular: 'remito', plural: 'remitos' },
    clave: (r) => r.id,
    etiqueta: (r) => r.numeroRemito,
    codigo: ordenes,
    columnas: [
      { clave: 'numero', encabezado: 'Número', principal: true, valor: (r) => r.numeroRemito },
      {
        clave: 'fecha',
        encabezado: 'Recepción',
        valor: (r) => fecha.transform(r.fechaRecepcion),
      },
      { clave: 'ordenes', encabezado: 'Orden de compra', valor: ordenes },
      {
        clave: 'lineas',
        encabezado: 'Sin factura',
        alinear: 'fin',
        valor: (r) => cantidad(r.lineas.length, 'línea', 'líneas'),
      },
    ],
    buscar: (consulta) => api.buscarRemitos(consulta, proveedorId()),
    paginada: true,
    descripcion: 'Remitos del proveedor con mercadería sin factura.',
    ficha: 'recepcion',
  };
}

/** Facturas del proveedor que admiten una nota de crédito: todas las que no están anuladas. */
export function fuenteFacturas(
  api: ComprobantesProveedorApi,
  proveedorId: () => number,
): FuenteReferencia<ComprobanteFilaDto> {
  return {
    nombre: { singular: 'factura', plural: 'facturas', femenino: true },
    clave: (f) => f.id,
    etiqueta: (f) => f.denominacion,
    codigo: (f) => formatearArs(f.importeTotal),
    columnas: [
      { clave: 'numero', encabezado: 'Factura', principal: true, valor: (f) => f.denominacion },
      { clave: 'emision', encabezado: 'Emisión', valor: (f) => fecha.transform(f.fechaEmision) },
      {
        clave: 'estado',
        encabezado: 'Estado',
        valor: (f) => ESTADO_COMPROBANTE_PROVEEDOR[f.estado].texto,
      },
      {
        clave: 'total',
        encabezado: 'Total',
        alinear: 'fin',
        valor: (f) => formatearArs(f.importeTotal),
      },
    ],
    buscar: (consulta) => api.buscarFacturas(consulta, proveedorId()),
    paginada: true,
    descripcion: 'Facturas vigentes del proveedor.',
    ficha: 'comprobante-proveedor',
  };
}

/** Condiciones de pago activas, para una factura sin orden de compra. */
export function fuenteCondiciones(
  api: ComprobantesProveedorApi,
): FuenteReferencia<CondicionPagoDto> {
  return {
    nombre: { singular: 'condición de pago', plural: 'condiciones de pago', femenino: true },
    clave: (c) => c.id,
    etiqueta: (c) => c.nombre,
    columnas: [
      { clave: 'nombre', encabezado: 'Nombre', principal: true, valor: (c) => c.nombre },
      { clave: 'cuotas', encabezado: 'Cuotas', alinear: 'fin', valor: (c) => c.cantidadCuotas },
      {
        clave: 'primera',
        encabezado: 'Primera cuota',
        alinear: 'fin',
        valor: (c) => textoDeDias(c.diasPrimeraCuota),
      },
    ],
    buscar: (consulta) => api.buscarCondicionesPago(consulta),
    ficha: 'condicion-pago',
  };
}

/** Contexto de la línea de una factura para buscar lo que puede facturar. */
export interface ContextoLinea {
  asociacion: () => Asociacion;
  proveedorId: () => number;
  /** Bienes o servicios: el tipo de la orden, o servicios en una factura sin documentos. */
  tipo: () => VarianteElegibleDto['tipo'];
  /** Ítems de la orden o de los remitos. */
  items: () => readonly ItemFactura[];
  /** Ítems de las demás líneas, que no se repiten. */
  enLaFactura: (clave: string) => boolean;
}

const textoDeItem = (i: ItemFactura) => `${i.variante.codigoSku} ${nombreVariante(i.variante)}`;

/**
 * Lo que puede facturar una línea. Contra remitos, solo sus ítems: los demás se rechazan. Contra una orden, las variantes
 * del proveedor: la que figura en la orden toma su línea y la que no figura supera la tolerancia de cantidad. Sin orden
 * ni remito, solo servicios.
 */
export function fuenteItems(
  api: ComprobantesProveedorApi,
  contexto: ContextoLinea,
): FuenteReferencia<ItemFactura> {
  const contraRemitos = () => contexto.asociacion() === 'REMITOS';
  return {
    nombre: { singular: 'variante', plural: 'variantes', femenino: true },
    clave: (i) => i.clave,
    etiqueta: (i) => nombreVariante(i.variante),
    codigo: (i) => i.variante.codigoSku,
    columnas: [
      { clave: 'codigoSku', encabezado: 'SKU', valor: (i) => i.variante.codigoSku },
      {
        clave: 'variante',
        encabezado: 'Variante',
        principal: true,
        valor: (i) => nombreVariante(i.variante),
      },
      {
        clave: 'pendiente',
        encabezado: 'Por facturar',
        alinear: 'fin',
        valor: (i) => (i.pendiente ? i.pendiente.toLocaleString('es-AR') : '—'),
      },
    ],
    buscar: (consulta) => {
      if (contraRemitos()) return buscarEnLista(contexto.items(), consulta, textoDeItem);
      return api.buscarVariantes(consulta, contexto.proveedorId(), contexto.tipo()).pipe(
        map((pagina) => ({
          ...pagina,
          datos: pagina.datos.map(
            (variante) =>
              contexto.items().find((i) => i.variante.varianteId === variante.varianteId) ??
              itemSuelto(variante, contexto.asociacion()),
          ),
        })),
      );
    },
    paginada: true,
    get descripcion() {
      if (contraRemitos()) return 'Mercadería de los remitos seleccionados que no tiene factura.';
      return contexto.asociacion() === 'ORDEN'
        ? 'Variantes activas del proveedor. Las que no figuran en la orden superan la tolerancia de cantidad.'
        : 'Servicios activos del proveedor.';
    },
    noElegible: (i) => (contexto.enLaFactura(i.clave) ? 'En la factura' : null),
  };
}

/** Líneas de la factura que puede acreditar una nota de crédito. */
export function fuenteLineasFactura(
  lineas: () => readonly LineaComprobanteDto[],
): FuenteReferencia<LineaComprobanteDto> {
  return {
    nombre: { singular: 'línea', plural: 'líneas', femenino: true },
    clave: (l) => l.id,
    etiqueta: nombreVariante,
    codigo: (l) => l.codigoSku,
    columnas: [
      { clave: 'codigoSku', encabezado: 'SKU', valor: (l) => l.codigoSku },
      { clave: 'variante', encabezado: 'Variante', principal: true, valor: nombreVariante },
      {
        clave: 'cantidad',
        encabezado: 'Facturada',
        alinear: 'fin',
        valor: (l) => l.cantidad.toLocaleString('es-AR'),
      },
      {
        clave: 'precio',
        encabezado: 'Precio',
        alinear: 'fin',
        valor: (l) => formatearArs(l.precioUnitario),
      },
    ],
    buscar: (consulta) =>
      buscarEnLista(lineas(), consulta, (l) => `${l.codigoSku} ${nombreVariante(l)}`),
    paginada: true,
    descripcion: 'Líneas de la factura que acredita la nota de crédito.',
  };
}
