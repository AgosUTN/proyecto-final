import { contextoSesion } from '../../shared/auth/contexto-sesion';
import type { Permiso } from '../../shared/auth/permisos';
import { em } from '../../shared/db/orm';
import { centavosAMonto, montoACentavos } from '../../shared/dinero';
import { ApiError, type ExcesoTolerancia } from '../../shared/http/api-error';
import { CondicionPago } from '../condiciones-pago/condicion-pago.entity';
import type { LineaOrdenCompra } from '../ordenes-compra/linea-orden-compra.entity';
import type { CapacidadLinea } from '../ordenes-compra/ordenes-compra.cantidades';
import { ordenesCompraService, type OrdenParaRecibir } from '../ordenes-compra/ordenes-compra.service';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { TipoProducto } from '../productos/producto.entity';
import { toleranciasEfectivas } from '../productos/productos.tolerancias';
import type { Proveedor } from '../proveedores/proveedor.entity';
import { proveedoresService } from '../proveedores/proveedores.service';
import type { RecepcionMercaderia } from '../recepciones/recepcion-mercaderia.entity';
import { claveDeItem } from '../recepciones/recepciones.items';
import { aprobarExcesos, maximoConTolerancia } from '../tolerancias-compra/tolerancias-compra.aprobacion';
import { toleranciasCompraService } from '../tolerancias-compra/tolerancias-compra.service';
import { Usuario } from '../usuarios/usuario.entity';
import {
  ComprobanteProveedor,
  EstadoComprobanteProveedor,
  TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';
import { remitosPorFacturar } from './comprobantes-proveedor.asociaciones';
import { ERRORES } from './comprobantes-proveedor.errors';
import { datosFiscales, subtotalDe } from './comprobantes-proveedor.fiscales';
import { imputacionService } from './comprobantes-proveedor.imputacion';
import type { FacturaAltaDto } from './comprobantes-proveedor.schemas';
import { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

/** Registro de la factura de un proveedor (decisiones de implementación, COMPROBANTE_PROVEEDOR). */

type LineaDto = FacturaAltaDto['lineas'][number];
type Resuelta = { variante: ProductoVariante; lineaOrden: LineaOrdenCompra | null };

/** Línea del alta con su posición en el cuerpo, para los errores. Importes en centavos. */
interface LineaAlta extends Resuelta {
  indice: number;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

/** Lo que resulta de los documentos que invoca la factura. */
interface Invocado {
  lineas: LineaAlta[];
  /** Orden de la factura, con lo que admite cada línea; nula en una factura sin orden. */
  orden: OrdenParaRecibir | null;
  recepciones: RecepcionMercaderia[];
  /** Valores que superan la tolerancia de cantidad: solo si la factura llegó primero. */
  excesos: ExcesoTolerancia[];
}

const campoDeLinea = (indice: number, nombre: string) => `lineas.${indice}.${nombre}`;

/** Líneas del alta, sin repetir su ítem. Cada error apunta al campo de su línea. */
function resolverLineas(dto: FacturaAltaDto, resolver: (linea: LineaDto, indice: number) => Resuelta): LineaAlta[] {
  const vistas = new Set<string>();
  return dto.lineas.map((linea, indice) => {
    const resuelta = resolver(linea, indice);
    const clave = claveDeItem(linea);
    if (vistas.has(clave)) throw new ApiError(ERRORES.LINEA_REPETIDA, { campo: campoDeLinea(indice, 'varianteId') });
    vistas.add(clave);
    const precioUnitario = montoACentavos(linea.precioUnitario);
    return {
      ...resuelta,
      indice,
      cantidad: linea.cantidad,
      precioUnitario,
      subtotal: subtotalDe(linea.cantidad, precioUnitario, indice),
    };
  });
}

/** Variantes activas de productos activos del proveedor, entre las que indican las líneas sin línea de orden. */
async function variantesDelProveedor(dto: FacturaAltaDto, proveedor: Proveedor): Promise<Map<number, ProductoVariante>> {
  const ids = dto.lineas.filter((linea) => linea.lineaOrdenId === null).map((linea) => linea.varianteId);
  const variantes = await em().find(
    ProductoVariante,
    {
      id: { $in: [...new Set(ids)] },
      activo: true,
      producto: { activo: true, proveedores: proveedor.id },
    },
    { populate: ['producto'] },
  );
  return new Map(variantes.map((variante) => [variante.id, variante]));
}

/**
 * Factura que llegó antes que el remito, o de servicios: consume las líneas de su orden. Una variante que no figura en
 * ella supera la tolerancia de cantidad, igual que en el remito.
 */
async function contraOrden(dto: FacturaAltaDto, proveedor: Proveedor): Promise<Invocado> {
  const [orden] = await ordenesCompraService.paraRecibir([dto.ordenId!]);
  if (!orden || orden.orden.proveedor.id !== proveedor.id || !orden.admite) {
    throw new ApiError(ERRORES.ORDEN_NO_DISPONIBLE, { campo: 'ordenId' });
  }
  const deOrden = new Map([...orden.capacidades].map(([linea, capacidad]) => [linea.id, { linea, capacidad }]));
  const enOrden = new Set([...deOrden.values()].map(({ linea }) => linea.variante.id));
  const tipo = orden.orden.lineas.getItems()[0]!.variante.producto.tipo;
  const variantes = await variantesDelProveedor(dto, proveedor);

  const lineas = resolverLineas(dto, (linea, indice) => {
    if (linea.lineaOrdenId !== null) {
      const propia = deOrden.get(linea.lineaOrdenId);
      if (!propia || propia.linea.variante.id !== linea.varianteId) {
        throw new ApiError(ERRORES.LINEA_ORDEN_INVALIDA, { campo: campoDeLinea(indice, 'varianteId') });
      }
      return { variante: propia.linea.variante, lineaOrden: propia.linea };
    }
    const variante = variantes.get(linea.varianteId);
    const campo = campoDeLinea(indice, 'varianteId');
    if (!variante) throw new ApiError(ERRORES.VARIANTE_NO_DISPONIBLE, { campo });
    if (enOrden.has(variante.id)) throw new ApiError(ERRORES.VARIANTE_EN_ORDEN, { campo });
    if (variante.producto.tipo !== tipo) throw new ApiError(ERRORES.TIPO_DISTINTO, { campo });
    return { variante, lineaOrden: null };
  });

  const excesos = lineas.flatMap(({ indice, cantidad, lineaOrden }): ExcesoTolerancia[] => {
    const capacidad: CapacidadLinea | undefined = lineaOrden ? deOrden.get(lineaOrden.id)?.capacidad : undefined;
    const maximo = capacidad?.porConsumir ?? 0;
    return cantidad > maximo ? [{ campo: campoDeLinea(indice, 'cantidad'), maximo, exceso: cantidad - maximo }] : [];
  });
  return { lineas, orden, recepciones: [], excesos };
}

/**
 * Factura que llegó después que sus remitos: no consume la orden y solo cubre los ítems que declaran esos remitos, de
 * una sola orden. Lo que factura de más queda observado en la imputación, sin tolerancia.
 */
async function contraRemitos(dto: FacturaAltaDto, proveedor: Proveedor): Promise<Invocado> {
  const porFacturar = await remitosPorFacturar(proveedor.id);
  const remitos = dto.recepcionIds.map((id, indice) => {
    const remito = porFacturar.find(({ recepcion }) => recepcion.id === id);
    if (!remito) throw new ApiError(ERRORES.REMITO_NO_DISPONIBLE, { campo: `recepcionIds.${indice}` });
    return remito.recepcion;
  });

  // Los ítems de los remitos: las líneas con alguna cantidad declarada, por línea de orden o por variante
  const clavesPorRemito = remitos.map((recepcion) => {
    const declaradas = recepcion.lineas.getItems().filter((linea) => linea.cantidadRemito > 0);
    return new Map(
      declaradas.map((linea) => [
        claveDeItem({ lineaOrdenId: linea.lineaOrden?.id ?? null, varianteId: linea.variante.id }),
        linea,
      ]),
    );
  });
  const lineas = resolverLineas(dto, (linea, indice) => {
    const clave = claveDeItem(linea);
    const item = clavesPorRemito.find((claves) => claves.has(clave))?.get(clave);
    if (!item || item.variante.id !== linea.varianteId) {
      throw new ApiError(ERRORES.LINEA_REMITO_INVALIDA, { campo: campoDeLinea(indice, 'varianteId') });
    }
    return { variante: item.variante, lineaOrden: item.lineaOrden ?? null };
  });
  const facturadas = new Set(dto.lineas.map(claveDeItem));
  clavesPorRemito.forEach((claves, indice) => {
    if (![...claves.keys()].some((clave) => facturadas.has(clave))) {
      throw new ApiError(ERRORES.REMITO_SIN_LINEAS, { campo: `recepcionIds.${indice}` });
    }
  });

  const ordenId = lineas.find((linea) => linea.lineaOrden)?.lineaOrden!.orden.id ?? null;
  const ajena = lineas.find((linea) => linea.lineaOrden && linea.lineaOrden.orden.id !== ordenId);
  if (ajena) throw new ApiError(ERRORES.VARIAS_ORDENES, { campo: campoDeLinea(ajena.indice, 'varianteId') });
  const [orden] = ordenId === null ? [] : await ordenesCompraService.paraRecibir([ordenId]);
  return { lineas, orden: orden ?? null, recepciones: remitos, excesos: [] };
}

/** Factura sin orden ni remito: solo de servicios del proveedor. Un bien siempre necesita su remito. */
async function sinDocumentos(dto: FacturaAltaDto, proveedor: Proveedor): Promise<Invocado> {
  const variantes = await variantesDelProveedor(dto, proveedor);
  const lineas = resolverLineas(dto, (linea, indice) => {
    if (linea.lineaOrdenId !== null) {
      throw new ApiError(ERRORES.LINEA_ORDEN_INVALIDA, { campo: campoDeLinea(indice, 'varianteId') });
    }
    const variante = variantes.get(linea.varianteId);
    const campo = campoDeLinea(indice, 'varianteId');
    if (!variante) throw new ApiError(ERRORES.VARIANTE_NO_DISPONIBLE, { campo });
    if (variante.producto.tipo !== TipoProducto.SERVICIO) throw new ApiError(ERRORES.BIEN_SIN_REMITO, { campo });
    return { variante, lineaOrden: null };
  });
  return { lineas, orden: null, recepciones: [], excesos: [] };
}

/**
 * Valores que superan la tolerancia de precio o la total contra la orden (decisiones de implementación,
 * TOLERANCIA_COMPRA). Se controlan siempre, llegue primera o segunda la factura, en las líneas con línea de orden. El
 * máximo y el exceso se informan en pesos.
 */
async function excesosDeImportes(lineas: LineaAlta[], importeNeto: number): Promise<ExcesoTolerancia[]> {
  const deOrden = lineas.filter((linea) => linea.lineaOrden);
  if (deOrden.length === 0) return [];
  const base = await toleranciasCompraService.obtener();
  const exceso = (campo: string, valor: number, maximo: number): ExcesoTolerancia[] =>
    valor > maximo ? [{ campo, maximo: centavosAMonto(maximo), exceso: centavosAMonto(valor - maximo) }] : [];

  const precios = deOrden.flatMap(({ indice, variante, lineaOrden, precioUnitario }) =>
    exceso(
      campoDeLinea(indice, 'precioUnitario'),
      precioUnitario,
      maximoConTolerancia(lineaOrden!.precioUnitario, toleranciasEfectivas(variante.producto, base).precio),
    ),
  );
  const valuacion = deOrden.reduce((total, linea) => total + linea.cantidad * linea.lineaOrden!.precioUnitario, 0);
  return [
    ...precios,
    ...exceso('importeNeto', importeNeto, maximoConTolerancia(valuacion, Number(base.toleranciaTotalPorcentaje))),
  ];
}

/** Plan de pago de la factura: el de su orden o el de la condición elegida, con la tasa de mora del proveedor. */
async function planDePago(dto: FacturaAltaDto, proveedor: Proveedor, orden: OrdenParaRecibir | null) {
  if (orden) {
    const { condicionPago, cantidadCuotas, diasPrimeraCuota, diasEntreCuotas, tasaInteresMoraAnual } = orden.orden;
    return { condicionPago, cantidadCuotas, diasPrimeraCuota, diasEntreCuotas, tasaInteresMoraAnual };
  }
  const condicion =
    dto.condicionPagoId === null ? null : await em().findOne(CondicionPago, { id: dto.condicionPagoId });
  if (!condicion?.activo) throw new ApiError(ERRORES.CONDICION_NO_DISPONIBLE, { campo: 'condicionPagoId' });
  return {
    condicionPago: condicion,
    cantidadCuotas: condicion.cantidadCuotas,
    diasPrimeraCuota: condicion.diasPrimeraCuota,
    diasEntreCuotas: condicion.diasEntreCuotas,
    tasaInteresMoraAnual: proveedor.tasaInteresMoraAnual,
  };
}

/** Un alta dentro de su transacción, con la imputación de su grupo. Devuelve el id de la factura guardada. */
export async function registrarFactura(dto: FacturaAltaDto, permisos: readonly Permiso[]): Promise<number> {
  const usuarioId = contextoSesion.usuarioId();
  if (usuarioId === null) throw new Error('El registro de una factura requiere una sesión.');

  // El proveedor, antes que las demás filas: la imputación depende de todos sus documentos
  const proveedor = await proveedoresService.bloquear(dto.proveedorId);
  if (!proveedor?.activo) throw new ApiError(ERRORES.PROVEEDOR_NO_DISPONIBLE, { campo: 'proveedorId' });
  if (dto.ordenId !== null && dto.recepcionIds.length > 0) {
    throw new ApiError(ERRORES.ASOCIACION_MIXTA, { campo: 'recepcionIds' });
  }
  const permiteSinOrden = permisos.includes('compras:registrar-sin-orden');
  const sinAsociacion = dto.ordenId === null && dto.recepcionIds.length === 0;
  if (sinAsociacion && !permiteSinOrden) throw new ApiError(ERRORES.SIN_ORDEN_NO_PERMITIDA, { campo: 'ordenId' });

  const { lineas, orden, recepciones, excesos } = sinAsociacion
    ? await sinDocumentos(dto, proveedor)
    : dto.ordenId !== null
      ? await contraOrden(dto, proveedor)
      : await contraRemitos(dto, proveedor);
  // Remitos que se registraron sin orden: la factura tampoco la tiene
  if (!orden && !permiteSinOrden) throw new ApiError(ERRORES.SIN_ORDEN_NO_PERMITIDA, { campo: 'recepcionIds' });

  const fiscales = await datosFiscales(
    dto,
    { proveedor, tipo: TipoComprobanteProveedor.FACTURA, letra: dto.letra },
    lineas.map((linea) => linea.subtotal),
  );
  const plan = await planDePago(dto, proveedor, orden);
  const motivoAprobacion = aprobarExcesos(
    [...excesos, ...(await excesosDeImportes(lineas, fiscales.importeNeto))],
    dto.motivoAprobacion,
    permisos,
    ERRORES,
  );

  const usuario = em().getReference(Usuario, usuarioId);
  const consume = dto.ordenId !== null;
  const factura = em().create(ComprobanteProveedor, {
    ...fiscales,
    ...plan,
    estado: EstadoComprobanteProveedor.PENDIENTE,
    fechaAprobacion: motivoAprobacion ? new Date() : null,
    motivoAprobacion,
    // Contra remitos, la orden ya está consumida: la factura no se asocia con ella
    orden: consume ? orden!.orden : null,
    facturaOriginal: null,
    usuarioRegistro: usuario,
    usuarioAprobacion: motivoAprobacion ? usuario : null,
  });
  factura.recepciones.add(recepciones);
  for (const { variante, lineaOrden, cantidad, precioUnitario, subtotal } of lineas) {
    em().create(LineaComprobanteProveedor, {
      comprobante: factura,
      variante,
      lineaOrden,
      lineaRecepcion: null,
      cantidad,
      precioUnitario,
      subtotal,
    });
  }
  await em().flush();
  if (consume) await ordenesCompraService.actualizarServicios(dto.ordenId!);
  await imputacionService.recalcular({ facturas: [factura.id] });
  return factura.id;
}
