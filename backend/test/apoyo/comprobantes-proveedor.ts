import request from 'supertest';
import { diaEnArgentina } from '../../src/shared/fecha';
import { lineaDeOrden, recepcion, type CambiosDeLinea, type Compras, type LineaDeOrden, type OrdenDePrueba, type VarianteDePrueba } from './compras';
import type { ContextoDePrueba } from './contexto';

export const RUTA_COMPROBANTES = '/api/comprobantes-proveedor';

/** Línea del alta de una factura. */
export interface LineaDeFactura {
  lineaOrdenId: number | null;
  varianteId: number;
  cantidad: number;
  precioUnitario: number;
}

export interface CambiosDeFactura {
  ordenId?: number | null;
  recepcionIds?: number[];
  condicionPagoId?: number | null;
  [campo: string]: unknown;
}

/** Línea de factura de una línea de orden; por defecto, 10 unidades al precio de la orden. */
export function facturar(linea: LineaDeOrden, cantidad = 10, precioUnitario = 100): LineaDeFactura {
  return { lineaOrdenId: linea.id, varianteId: linea.varianteId, cantidad, precioUnitario };
}

const redondear = (valor: number) => Math.round(valor * 100) / 100;

/** Importes que cierran con el neto de las líneas, con el 21 % de IVA. */
export function importesDe(neto: number) {
  const iva = redondear(neto * 0.21);
  return {
    importeNeto: neto,
    importeIva: iva,
    importeExento: 0,
    importePercepciones: 0,
    importeTotal: redondear(neto + iva),
  };
}

let ultimoNumero = 0;

/** Cuerpo del alta de una factura, con un número nuevo. */
export function factura(proveedorId: number, lineas: LineaDeFactura[], cambios: CambiosDeFactura = {}) {
  return {
    proveedorId,
    letra: 'A',
    puntoVenta: 1,
    numero: ++ultimoNumero,
    fechaEmision: diaEnArgentina(),
    cae: null,
    fechaVencimientoCae: null,
    ...importesDe(lineas.reduce((total, linea) => total + linea.cantidad * linea.precioUnitario, 0)),
    ordenId: null,
    recepcionIds: [],
    condicionPagoId: null,
    lineas,
    motivoAprobacion: null,
    ...cambios,
  };
}

export interface LineaDeNota {
  lineaFacturaId: number;
  cantidad: number;
  precioUnitario?: number;
  importe?: number | null;
  lineaRecepcionId?: number | null;
}

/** Cuerpo del alta de una nota de crédito, con un número nuevo. */
export function nota(facturaId: number, lineas: LineaDeNota[], cambios: object = {}) {
  const completas = lineas.map((linea) => ({
    precioUnitario: linea.cantidad > 0 ? 100 : 0,
    importe: null,
    lineaRecepcionId: null,
    ...linea,
  }));
  return {
    facturaId,
    puntoVenta: 1,
    numero: ++ultimoNumero,
    fechaEmision: diaEnArgentina(),
    cae: null,
    fechaVencimientoCae: null,
    ...importesDe(
      completas.reduce(
        (total, linea) => total + (linea.cantidad > 0 ? linea.cantidad * linea.precioUnitario : (linea.importe ?? 0)),
        0,
      ),
    ),
    lineas: completas,
    ...cambios,
  };
}

/** Solicitudes del circuito de comprobantes, con la sesión que se indique. */
export function circuito(contexto: ContextoDePrueba, compras: Compras, gerente: string[]) {
  let ultimoRemito = 0;
  const publicar = (ruta: string, body: object | undefined, cookie: string[]) =>
    request(contexto.app).post(ruta).set('Cookie', cookie).send(body);
  return {
    registrarFactura: (body: object, cookie = gerente) => publicar(RUTA_COMPROBANTES, body, cookie),
    registrarNota: (body: object, cookie = gerente) => publicar(`${RUTA_COMPROBANTES}/notas-credito`, body, cookie),
    anular: (id: number, cookie = gerente) => publicar(`${RUTA_COMPROBANTES}/${id}/anular`, undefined, cookie),
    /** Registra la factura de una línea de orden contra esa orden o, con `recepcionIds`, contra esos remitos. */
    facturarLinea: async (orden: OrdenDePrueba, cantidad: number, cambios: CambiosDeFactura = {}) =>
      (
        await publicar(
          RUTA_COMPROBANTES,
          factura(compras.proveedorId, [facturar(orden.lineas[0]!, cantidad)], {
            ordenId: cambios.recepcionIds ? null : orden.id,
            ...cambios,
          }),
          gerente,
        ).expect(201)
      ).body.datos,
    /** Acredita unidades de la única línea de una factura. */
    acreditar: async (original: { id: number; lineas: { id: number }[] }, cantidad: number) =>
      (
        await publicar(
          `${RUTA_COMPROBANTES}/notas-credito`,
          nota(original.id, [{ lineaFacturaId: original.lineas[0]!.id, cantidad }]),
          gerente,
        ).expect(201)
      ).body.datos,
    /**
     * Factura de un servicio sin orden, que se imputa al registrarse y genera sus compromisos. Sin IVA, para que el total
     * sea `importe`.
     */
    facturarServicio: async (
      servicio: VarianteDePrueba,
      importe: number,
      cambios: CambiosDeFactura = {},
    ) =>
      (
        await publicar(
          RUTA_COMPROBANTES,
          factura(
            compras.proveedorId,
            [{ lineaOrdenId: null, varianteId: servicio.id, cantidad: 1, precioUnitario: importe }],
            { condicionPagoId: compras.condicionPagoId, importeIva: 0, importeTotal: importe, ...cambios },
          ),
          gerente,
        ).expect(201)
      ).body.datos,
    consultar: (ruta = '', query: object = {}, cookie = gerente) =>
      request(contexto.app).get(`${RUTA_COMPROBANTES}${ruta}`).set('Cookie', cookie).query(query),
    obtener: async (id: number) =>
      (await request(contexto.app).get(`${RUTA_COMPROBANTES}/${id}`).set('Cookie', gerente).expect(200)).body.datos,
    /** Registra un remito y devuelve la recepción. Contra órdenes, salvo que `cambios` indique facturas. */
    recibir: async (
      ordenes: OrdenDePrueba[],
      lineas: [linea: LineaDeOrden, cambios?: CambiosDeLinea][],
      cambios: object = {},
    ) => {
      const { body } = await publicar(
        '/api/recepciones',
        recepcion(
          compras.proveedorId,
          ordenes,
          lineas.map(([linea, propios]) => lineaDeOrden(linea, propios)),
          { numeroRemito: `R-${++ultimoRemito}`, ...cambios },
        ),
        gerente,
      ).expect(201);
      return body.datos;
    },
    resolver: (lineaRecepcionId: number, body: object) =>
      publicar(`/api/recepciones/lineas/${lineaRecepcionId}/resolucion`, { observacion: null, ...body }, gerente),
  };
}

export type Circuito = ReturnType<typeof circuito>;
