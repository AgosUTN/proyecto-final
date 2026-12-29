import { LockMode, type FilterQuery } from '@mikro-orm/mysql';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { descuentosVigentes, type DescuentoVigente } from '../../shared/db/descuentos';
import { notificarEventoDeVenta } from '../../shared/db/eventos-venta';
import { em } from '../../shared/db/orm';
import { montoACentavos } from '../../shared/dinero';
import { Direccion } from '../../shared/direccion';
import { diaEnArgentina } from '../../shared/fecha';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { escaparLike, paginar } from '../../shared/http/paginacion';
import { CanalVenta, NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import type { ClienteMayorista } from '../clientes-mayoristas/cliente-mayorista.entity';
import { devueltasPorLinea, notasDeVenta, reintegrosDeVenta } from '../comprobantes/notas-credito.consultas';
import type { DatosFiscales } from '../datos-fiscales/datos-fiscales.entity';
import { datosFiscalesService } from '../datos-fiscales/datos-fiscales.service';
import { MedioPago } from '../medios-pago/medio-pago.entity';
import { pagosService } from '../pagos/pagos.service';
import { EstadoCobro } from '../pagos/procesador-pagos';
import { politicaDevolucionService } from '../politica-devolucion/politica-devolucion.service';
import { ProductoVariante } from '../productos/producto-variante.entity';
import { TipoProducto, type Producto } from '../productos/producto.entity';
import { preciosVigentes } from '../productos/productos.precios';
import { TipoMovimientoStock } from '../stock/movimiento-stock.entity';
import { StockDisponible } from '../stock/stock-disponible.entity';
import { ERRORES as ERRORES_STOCK } from '../stock/stock.errors';
import { stockService } from '../stock/stock.service';
import { Usuario } from '../usuarios/usuario.entity';
import { cobradoDeCuota, Cuota, saldoDeCuota } from './cuota.entity';
import { EstadoLineaVenta, LineaVenta } from './linea-venta.entity';
import { numeroDeVenta } from './numero-venta';
import { EstadoFacturacion, EstadoVenta, Venta } from './venta.entity';
import { cargarImpedimentos } from './ventas-edicion.externos';
import { esADistancia } from './ventas.arrepentimiento';
import { calcularVenta, type VentaCalculada } from './ventas.calculo';
import { ERRORES } from './ventas.errors';
import { llevaPedido, seEntregaAlCompletarse } from './ventas.entrega';
import type {
  CambioMedioPagoDto,
  DescuentoVigenteQueryDto,
  EntregaDto,
  ReceptorDto,
  VendedorPaginaDto,
  VentaAltaDto,
  VentaPaginaDto,
} from './ventas.schemas';

/** Relaciones que necesita el mapper de una venta. */
const POBLAR_DETALLE = [
  'canal',
  'medioPago',
  'vendedor',
  'clienteMayorista',
  'lineas',
  'lineas.variante',
  'lineas.variante.producto',
  'cuotas',
  'comprobantes',
  'comprobantes.notaCredito.lineas',
  'comprobantes.notaCredito.usuario',
  'ediciones',
  'ediciones.usuario',
] as const;
const POBLAR_FILA = ['canal', 'medioPago', 'vendedor', 'clienteMayorista', 'lineas'] as const;
/** Relaciones que necesitan las operaciones sobre una venta pendiente. */
const POBLAR_OPERACION = ['canal', 'medioPago', 'lineas', 'lineas.variante', 'cuotas'] as const;
/** Largo máximo del motivo de rechazo de la factura que se conserva, como el del comprobante. */
const LARGO_DEL_MOTIVO_DE_RECHAZO = 500;

/** RNS-VMO-01: tipo de movimiento de stock de cada canal (decisiones de implementación, MOVIMIENTO_STOCK). */
export const TIPO_MOVIMIENTO: Record<NombreCanalVenta, TipoMovimientoStock> = {
  [NombreCanalVenta.MOSTRADOR]: TipoMovimientoStock.VENTA_MOSTRADOR,
  [NombreCanalVenta.MERCADO_LIBRE]: TipoMovimientoStock.VENTA_ML,
  [NombreCanalVenta.ECOMMERCE_PROPIO]: TipoMovimientoStock.VENTA_ECOMMERCE,
  [NombreCanalVenta.REDES_SOCIALES]: TipoMovimientoStock.VENTA_REDES_SOCIALES,
  [NombreCanalVenta.VENTA_MANUAL_MAYORISTA]: TipoMovimientoStock.VENTA_MAYORISTA,
};

/**
 * Alícuota de IVA de una línea: la general del negocio, porque el modelo de dominio no define una por producto
 * (decisiones de implementación, VENTA). Si el equipo la incorpora al producto, se toma de ahí.
 */
function alicuotaDe(_producto: Producto, fiscales: DatosFiscales): number {
  return fiscales.alicuotaIvaGeneral;
}

/**
 * Estado de facturación que el sistema propone al cargar una venta (decisiones de implementación, VENTA): pendiente de
 * facturación si el total supera el importe máximo del ticket o si se informó el CUIT del receptor; sin facturar en
 * los demás casos. Sin importe máximo configurado, no hay umbral.
 */
export function proponerFacturacion(
  totalNeto: number,
  cuitReceptor: string | null,
  fiscales: Pick<DatosFiscales, 'montoMaximoTicket'>,
): EstadoFacturacion {
  const superaElTicket = fiscales.montoMaximoTicket != null && totalNeto > fiscales.montoMaximoTicket;
  return superaElTicket || cuitReceptor ? EstadoFacturacion.PENDIENTE_FACTURACION : EstadoFacturacion.SIN_FACTURAR;
}

/** Venta bloqueada hasta el fin de la transacción, para que dos operaciones sobre ella no se pisen. */
export async function bloquear(id: number): Promise<Venta> {
  const venta = await em().findOneOrFail(Venta, { id }, { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true });
  await em().populate(venta, [...POBLAR_OPERACION], { refresh: true });
  return venta;
}

/** RNS-VMO-03: falla si el stock de alguna línea no alcanza. Es un control previo: el definitivo lo hace `completar`. */
async function verificarStock(venta: Venta): Promise<void> {
  const lineas = venta.lineas.getItems();
  const stocks = await em().find(StockDisponible, { variante: { $in: lineas.map((l) => l.variante.id) } }, { refresh: true });
  const disponible = new Map(stocks.map((s) => [s.variante.id, s.cantidadDisponible]));
  lineas.forEach((linea, indice) => {
    if ((disponible.get(linea.variante.id) ?? 0) < linea.cantidad) {
      throw new ApiError(ERRORES.STOCK_INSUFICIENTE, { campo: `lineas.${indice}.cantidad` });
    }
  });
}

/**
 * Completa una venta pendiente (RNS-VENTA-05): descuenta el stock de cada línea con el movimiento de su canal
 * (RNS-VMO-01/03) y, si el canal no requiere envío, la deja entregada en el mismo acto. En la venta de contado, cuyo
 * cobro está confirmado, registra el pago de su cuota (RNS-CUO-06); con `cuotasPactadas`, las cuotas conservan el
 * estado con que se cargaron (RNS-CUO-08), porque su pago no cambia el estado de la venta. Avisa a los módulos que
 * reaccionan a la venta completada.
 */
export async function completar(venta: Venta, opciones: { cuotasPactadas?: boolean } = {}): Promise<void> {
  const tipo = TIPO_MOVIMIENTO[venta.canal.nombre];
  // En orden de variante, para que dos ventas simultáneas bloqueen el stock en el mismo orden
  const lineas = venta.lineas.getItems().map((linea, indice) => ({ linea, indice }));
  lineas.sort((a, b) => a.linea.variante.id - b.linea.variante.id);
  for (const { linea, indice } of lineas) {
    try {
      await stockService.registrarMovimiento({ variante: linea.variante, tipo, cantidad: -linea.cantidad, lineaVenta: linea });
    } catch (error) {
      // RNS-VMO-03: una venta no se completa si el stock de alguna línea es insuficiente
      if (error instanceof ApiError && error.code === ERRORES_STOCK.NEGATIVO.code) {
        throw new ApiError(ERRORES.STOCK_INSUFICIENTE, { campo: `lineas.${indice}.cantidad` });
      }
      throw error;
    }
  }

  if (!opciones.cuotasPactadas) {
    const ahora = new Date();
    for (const cuota of venta.cuotas) {
      cuota.fechaPago ??= ahora;
      // La tienda online ya informó lo que cobró, que puede diferir del importe de una venta editada
      cuota.importeCobrado ||= cuota.importe;
    }
  }
  // Desde este momento corre el plazo para editarla (decisiones de implementación, VENTA)
  venta.fechaCompletada = new Date();
  // RNS-VENTA-05: sin pedido, la venta se entrega en el mismo acto en que se completa (RNS-CAN-01), salvo la compra de
  // la tienda online que se retira en el local
  venta.estado = seEntregaAlCompletarse(venta) ? EstadoVenta.ENTREGADA : EstadoVenta.COMPLETADA;
  await em().flush();
  await notificarEventoDeVenta('COMPLETADA', venta.id);
}

/**
 * Inicia el cobro de una venta pendiente según su medio de pago (decisiones de implementación, VENTA): sin
 * procesamiento, lo confirma el empleado y la venta se completa en el acto; con procesamiento, se crea el cobro en el
 * procesador de pagos y la venta queda pendiente hasta conocer su resultado.
 */
async function cobrar(venta: Venta): Promise<void> {
  if (!venta.medioPago.requiereProcesamiento) return completar(venta);

  await verificarStock(venta);
  const [cuota] = venta.cuotas.getItems();
  if (!cuota) throw new Error(`La venta ${venta.id} no tiene cuotas (RNS-CUO-01).`);
  const cobro = await pagosService.crearCobro({
    importe: cuota.importe,
    medio: venta.medioPago.nombre,
    descripcion: `Venta ${numeroDeVenta(venta.id)}`,
  });
  // RNS-CUO-05
  cuota.referenciaPagoExterna = cobro.referencia;
  cuota.codigoQrCobro = cobro.qr ?? null;
  cuota.vencimientoCobro = cobro.vencimiento ?? null;
  await em().flush();
}

/** Borra el código QR de un cobro que ya se resolvió. La cuota conserva su referencia (RNS-CUO-05). */
function quitarCodigoQr(cuota: Cuota): void {
  cuota.codigoQrCobro = null;
  cuota.vencimientoCobro = null;
}

/** Deja la cuota sin cobro, porque se rechazó, venció o se canceló: la venta admite otro medio de pago o su cancelación. */
function quitarCobro(cuota: Cuota): void {
  cuota.referenciaPagoExterna = null;
  quitarCodigoQr(cuota);
}

/** Cuota de una venta pendiente con su cobro en proceso. Falla si la venta no está pendiente o no lo tiene. */
function cobroEnProceso(venta: Venta): { cuota: Cuota; referencia: string } {
  if (venta.estado !== EstadoVenta.PENDIENTE) throw new ApiError(ERRORES.ESTADO_INVALIDO);
  const cuota = venta.cuotas.getItems().find((c) => c.referenciaPagoExterna);
  if (!cuota?.referenciaPagoExterna) throw new ApiError(ERRORES.SIN_COBRO_EN_PROCESO);
  return { cuota, referencia: cuota.referenciaPagoExterna };
}

/**
 * Deja cancelada una venta bloqueada (RNS-VENTA-05): si estaba cobrada, reversa sus movimientos de stock (RNS-VMO-04);
 * deja sus líneas canceladas y avisa a los módulos que reaccionan a la cancelación (nota de crédito, pedido), que
 * pueden impedirla.
 */
export async function anular(venta: Venta): Promise<void> {
  if (venta.estado !== EstadoVenta.PENDIENTE) {
    // RNS-VMO-04: un movimiento de reversión por cada movimiento de venta; los originales no se modifican
    const lineas = venta.lineas.getItems().filter((linea) => linea.estado !== EstadoLineaVenta.CANCELADA);
    lineas.sort((a, b) => a.variante.id - b.variante.id);
    // Las unidades que el cliente ya devolvió no se reversan: las resolvió su nota de crédito
    const devueltas = devueltasPorLinea(await notasDeVenta(venta.id));
    for (const linea of lineas) {
      const unidades = linea.cantidad - (devueltas.get(linea.id) ?? 0);
      if (unidades === 0) continue;
      await stockService.registrarMovimiento({
        variante: linea.variante,
        tipo: TipoMovimientoStock.REVERSION_VENTA,
        cantidad: unidades,
        lineaVenta: linea,
      });
    }
  }
  for (const linea of venta.lineas) linea.estado = EstadoLineaVenta.CANCELADA;
  venta.estado = EstadoVenta.CANCELADA;
  await em().flush();
  await notificarEventoDeVenta('CANCELADA', venta.id);
}

/**
 * La venta de la tienda online se cobra y se cancela en Tiendanube (decisiones de implementación, VENTA): el sistema
 * no la cancela, no le cambia el medio de pago ni consulta o cancela su cobro.
 */
function rechazarSiEsDeLaTienda(venta: Venta): void {
  if (venta.canal.nombre === NombreCanalVenta.ECOMMERCE_PROPIO) throw new ApiError(ERRORES.GESTIONADA_EN_LA_TIENDA);
}

/** Estados desde los que una venta pasa a CANCELADA (RNS-VENTA-05). */
const ESTADOS_CANCELABLES: readonly EstadoVenta[] = [EstadoVenta.PENDIENTE, EstadoVenta.COMPLETADA, EstadoVenta.ENTREGADA];

/**
 * Reintegra el cobro de una venta que se cancela, si lo cobró el procesador de pagos (decisiones de implementación,
 * VENTA). Un cobro en proceso se cancela; si en el momento de cancelarlo ya se había aprobado, se reintegra. Uno
 * rechazado no tiene nada que reintegrar. Es lo último que hace la cancelación, porque no se revierte con la transacción.
 */
async function reintegrarCobro(venta: Venta): Promise<void> {
  // Lo que sus notas de crédito ya devolvieron no se reintegra otra vez
  const { reintegrado } = await reintegrosDeVenta(venta);
  for (const cuota of venta.cuotas) {
    if (!cuota.referenciaPagoExterna) continue;
    let cobro = await pagosService.consultarEstado(cuota.referenciaPagoExterna);
    if (cobro?.estado === EstadoCobro.PENDIENTE) {
      if (await pagosService.cancelarCobro(cuota.referenciaPagoExterna)) {
        quitarCobro(cuota);
        continue;
      }
      // El comprador pagó, o el cobro venció, entre la consulta y la cancelación
      cobro = await pagosService.consultarEstado(cuota.referenciaPagoExterna);
      if (cobro?.estado === EstadoCobro.PENDIENTE) throw new ApiError(ERRORES.COBRO_EN_PROCESO);
    }
    quitarCodigoQr(cuota);
    if (cobro?.estado !== EstadoCobro.APROBADO) continue;
    // Se reintegra lo que se cobró, no el importe que dejó una edición; el cobro sin confirmar todavía no lo registró
    const cobrado = cuota.fechaPago ? cobradoDeCuota(cuota) : cuota.importe;
    if (cobrado <= reintegrado) continue;
    const reintegro = await pagosService.reintegrar(cuota.referenciaPagoExterna, cobrado - reintegrado);
    if (!reintegro) throw new ApiError(ERRORES.REINTEGRO_RECHAZADO);
  }
}

/** Línea de una venta con su variante, su precio en centavos y su alícuota, lista para calcular los importes. */
export interface LineaPreparada {
  variante: ProductoVariante;
  cantidad: number;
  precioUnitario: number;
  descuentoAplicado: number;
  alicuotaIva: number;
}

/**
 * Resuelve las líneas de una venta que se registra: variantes de bienes y productos activos (un servicio solo se usa
 * en compras, decisiones de implementación, PRODUCTO), y el precio de cada una, que es el
 * vigente del producto o el que indica quien la registra (RNS-VENTA-10; RNS-ROL-01 y RNS-VENTA-09). Con
 * `conDescuentos`, la línea que no indica un descuento lleva el vigente de su variante para esa cantidad; el descuento
 * que indica quien registra la venta lo reemplaza (decisiones de implementación, LINEA_VENTA).
 *
 * `registradas`: líneas de la venta que se edita, por variante. La que se conserva mantiene su alícuota y, si no se
 * indican, su precio y su descuento; admite una variante inactiva mientras no supere la cantidad registrada.
 */
export async function prepararLineas(
  lineas: VentaAltaDto['lineas'],
  fiscales: DatosFiscales,
  opciones: { conDescuentos?: boolean; registradas?: ReadonlyMap<number, LineaVenta> } = {},
): Promise<LineaPreparada[]> {
  const encontradas = await em().find(
    ProductoVariante,
    { id: { $in: lineas.map((linea) => linea.varianteId) } },
    { populate: ['producto'] },
  );
  const variantes = new Map(encontradas.map((variante) => [variante.id, variante]));
  const precios = await preciosVigentes([...new Set(encontradas.map((variante) => variante.producto.id))]);

  const resueltas = lineas.map((linea, indice) => {
    const variante = variantes.get(linea.varianteId);
    if (variante?.producto.tipo === TipoProducto.SERVICIO) {
      throw new ApiError(ERRORES.VARIANTE_SERVICIO, { campo: `lineas.${indice}.varianteId` });
    }
    const registrada = opciones.registradas?.get(linea.varianteId) ?? null;
    const seConserva = registrada !== null && linea.cantidad <= registrada.cantidad;
    if (!variante || (!seConserva && (!variante.activo || !variante.producto.activo))) {
      throw new ApiError(ERRORES.VARIANTE_INACTIVA, { campo: `lineas.${indice}.varianteId` });
    }
    const precioUnitario =
      linea.precioUnitario !== null
        ? montoACentavos(linea.precioUnitario)
        : (registrada?.precioUnitarioVendido ?? precios.get(variante.producto.id));
    if (precioUnitario === undefined) {
      throw new ApiError(ERRORES.PRODUCTO_SIN_PRECIO, { campo: `lineas.${indice}.varianteId` });
    }
    return {
      variante,
      cantidad: linea.cantidad,
      precioUnitario,
      descuentoIndicado: linea.descuentoAplicado ?? registrada?.descuentoAplicado ?? null,
      alicuotaIva: registrada?.alicuotaIva ?? alicuotaDe(variante.producto, fiscales),
    };
  });

  // Solo se consulta por las líneas sin un descuento indicado: el que indica quien registra la venta lo reemplaza
  const sinIndicar = opciones.conDescuentos ? resueltas.filter((linea) => linea.descuentoIndicado === null) : [];
  const vigentes = await descuentosVigentes(
    sinIndicar.map((linea) => ({
      varianteId: linea.variante.id,
      cantidad: linea.cantidad,
      precioUnitario: linea.precioUnitario,
    })),
  );
  const vigenteDe = new Map(sinIndicar.map((linea, indice) => [linea, vigentes[indice]]));

  return resueltas.map((linea) => ({
    variante: linea.variante,
    cantidad: linea.cantidad,
    precioUnitario: linea.precioUnitario,
    descuentoAplicado: linea.descuentoIndicado ?? vigenteDe.get(linea)?.porcentaje ?? 0,
    alicuotaIva: linea.alicuotaIva,
  }));
}

/** Importes de una venta que se registra, con el IVA según los datos fiscales (decisiones de implementación, VENTA). */
export function calcularImportes(
  lineas: readonly LineaPreparada[],
  totalEnvio: number,
  fiscales: Pick<DatosFiscales, 'alicuotaIvaGeneral' | 'preciosIncluyenIva'>,
) {
  const calculo = calcularVenta(lineas, {
    totalEnvio,
    alicuotaEnvio: fiscales.alicuotaIvaGeneral,
    preciosIncluyenIva: fiscales.preciosIncluyenIva,
  });
  if (calculo.totalNeto <= 0) throw new ApiError(ERRORES.TOTAL_INVALIDO);
  return calculo;
}

interface DatosDeVenta {
  lineas: readonly LineaPreparada[];
  calculo: VentaCalculada;
  canal: CanalVenta;
  medioPago: MedioPago;
  estadoFacturacion: EstadoFacturacion;
  receptor: ReceptorDto | null;
  entrega?: EntregaDto | null;
  clienteMayorista?: ClienteMayorista;
}

/**
 * Crea una venta pendiente con sus líneas y sus importes congelados (RNS-VENTA-07/10/11/14). Las cuotas las agrega
 * quien la registra. RNS-VENTA-06: en una venta manual el vendedor es obligatorio y es quien tiene la sesión; la venta
 * automática, como la que ingresa desde la tienda online, no tiene vendedor.
 */
export async function crearVenta(datos: DatosDeVenta, opciones: { automatica?: boolean } = {}): Promise<Venta> {
  const vendedorId = opciones.automatica ? null : contextoSesion.usuarioId();
  if (vendedorId === null && !opciones.automatica) {
    throw new Error('El registro de una venta manual requiere una sesión (RNS-VENTA-06).');
  }

  const { calculo, receptor, entrega } = datos;
  const diasArrepentimiento = esADistancia(datos.canal.nombre) ? await politicaDevolucionService.diasADistancia() : null;
  const venta = em().create(Venta, {
    totalBruto: calculo.totalBruto,
    totalDescuentos: calculo.totalDescuentos,
    totalImpuestos: calculo.totalImpuestos,
    totalEnvio: calculo.totalEnvio,
    totalNeto: calculo.totalNeto,
    estado: EstadoVenta.PENDIENTE,
    estadoFacturacion: datos.estadoFacturacion,
    cuitReceptor: receptor?.cuit ?? null,
    razonSocialReceptor: receptor?.razonSocial ?? null,
    condicionIvaReceptor: receptor?.condicionIva ?? null,
    tipoDocumentoReceptor: receptor?.tipoDocumento ?? null,
    numeroDocumentoReceptor: receptor?.numeroDocumento ?? null,
    domicilioReceptor: receptor?.domicilio ?? null,
    diasArrepentimiento,
    nombreDestinatario: entrega?.nombreDestinatario ?? null,
    telefonoContacto: entrega?.telefonoContacto ?? null,
    direccionDestino: entrega ? Object.assign(new Direccion(), entrega.direccion) : null,
    emailDestinatario: entrega?.emailDestinatario ?? null,
    tipoDocumentoDestinatario: entrega?.tipoDocumento ?? null,
    numeroDocumentoDestinatario: entrega?.numeroDocumento ?? null,
    canal: datos.canal,
    medioPago: datos.medioPago,
    vendedor: vendedorId === null ? null : em().getReference(Usuario, vendedorId),
    clienteMayorista: datos.clienteMayorista ?? null,
  });
  datos.lineas.forEach((linea, indice) => {
    em().create(LineaVenta, {
      venta,
      variante: linea.variante,
      cantidad: linea.cantidad,
      precioUnitarioVendido: linea.precioUnitario,
      descuentoAplicado: linea.descuentoAplicado,
      subtotal: calculo.lineas[indice]!.subtotal,
      alicuotaIva: linea.alicuotaIva,
      estado: EstadoLineaVenta.VIGENTE,
    });
  });
  return venta;
}

/** Ventas (RNS-VENTA-01 a 16): registro con control de stock, cobro, cancelación y consulta. */
export const ventasService = {
  /**
   * Usuarios que registraron al menos una venta, activos o no: las opciones del filtro por vendedor del historial
   * (decisiones de implementación, VENTA). Quien consulta ventas no accede al maestro de usuarios.
   */
  async vendedores(query: VendedorPaginaDto) {
    const filas: { id: number }[] = await em()
      .getConnection()
      .execute('select distinct vendedor_id as id from venta where vendedor_id is not null');
    return paginar(em(), Usuario, query, {
      buscarEn: ['nombreUsuario'],
      where: { id: { $in: filas.map((fila) => fila.id) } },
    });
  },

  /**
   * Descuento vigente de una línea que se está cargando: lo que la venta aplicará si no se indica otro descuento. Una
   * variante inactiva, sin precio o de un servicio no tiene descuento, porque no puede venderse.
   */
  async descuentoVigente(query: DescuentoVigenteQueryDto): Promise<DescuentoVigente | null> {
    const variante = await buscarOFallar(ProductoVariante, query.varianteId, { populate: ['producto'] });
    if (variante.producto.tipo === TipoProducto.SERVICIO) return null;
    if (!variante.activo || !variante.producto.activo) return null;
    const precioUnitario =
      query.precioUnitario !== undefined
        ? montoACentavos(query.precioUnitario)
        : (await preciosVigentes([variante.producto.id])).get(variante.producto.id);
    if (precioUnitario === undefined) return null;
    const [vigente] = await descuentosVigentes([
      { varianteId: variante.id, cantidad: query.cantidad, precioUnitario },
    ]);
    return vigente ?? null;
  },

  listar(query: VentaPaginaDto) {
    const where: FilterQuery<Venta> = {};
    if (query.estado !== undefined) where.estado = query.estado;
    if (query.estadoFacturacion !== undefined) where.estadoFacturacion = query.estadoFacturacion;
    if (query.canal !== undefined) where.canal = { nombre: query.canal };
    if (query.medioPago !== undefined) where.medioPago = { nombre: query.medioPago };
    if (query.vendedorId !== undefined) where.vendedor = query.vendedorId;
    if (query.clienteMayoristaId !== undefined) where.clienteMayorista = query.clienteMayoristaId;
    if (query.desde || query.hasta) {
      where.fechaVenta = {
        ...(query.desde && { $gte: query.desde }),
        ...(query.hasta && { $lt: query.hasta }),
      };
    }
    if (query.q) {
      // «V-00412», «412»: el número de la venta es su identificador
      const numero = /^v?-?0*(\d{1,15})$/i.exec(query.q);
      const patron = `%${escaparLike(query.q)}%`;
      where.$or = [
        ...(numero ? [{ id: Number(numero[1]) }] : []),
        { razonSocialReceptor: { $like: patron } },
        { cuitReceptor: { $like: `%${escaparLike(query.q.replace(/-/g, ''))}%` } },
        { clienteMayorista: { razonSocial: { $like: patron } } },
      ];
    }
    return paginar(em(), Venta, query, {
      where,
      populate: [...POBLAR_FILA],
      ordenes: {
        fecha: (direccion) => ({ fechaVenta: direccion }),
        total: (direccion) => ({ totalNeto: direccion }),
      },
    });
  },

  /** Venta con sus líneas y cuotas. `refresh`: las operaciones la modifican dentro de su transacción. */
  async obtener(id: number): Promise<Venta> {
    const venta = await buscarOFallar(Venta, id, { populate: [...POBLAR_DETALLE], refresh: true });
    // El detalle informa si la venta admite una edición, que también depende de su pedido y de sus devoluciones
    await cargarImpedimentos(venta);
    return venta;
  },

  /**
   * Registra una venta de mostrador o de redes sociales (CUU1.1 a 1.3, CUU12.1). Congela precios, subtotales y totales
   * (RNS-VENTA-07/10/11/14) y la cobra según su medio de pago.
   */
  async registrar(dto: VentaAltaDto): Promise<Venta> {
    const id = await em().transactional(async () => {
      // No se registran ventas sin los datos fiscales del negocio (decisiones de implementación, DATOS_FISCALES)
      const fiscales = await datosFiscalesService.obtenerCompletos();
      // RNS-VENTA-02 y RNS-VENTA-03: exactamente un canal y un medio de pago
      const canal = await em().findOneOrFail(CanalVenta, { nombre: dto.canal });
      const medioPago = await em().findOneOrFail(MedioPago, { nombre: dto.medioPago });
      // RNS-CAN-01: el envío se admite en un canal con `requiere_envio`
      if ((dto.entrega || dto.totalEnvio > 0) && !canal.requiereEnvio) {
        throw new ApiError(ERRORES.ENVIO_NO_CORRESPONDE, { campo: dto.entrega ? 'entrega' : 'totalEnvio' });
      }
      // RNS-VENTA-12: sin pedido, el envío es 0. La venta lleva pedido cuando informa sus datos de entrega (CUU12.1)
      if (dto.totalEnvio > 0 && !dto.entrega) throw new ApiError(ERRORES.ENVIO_SIN_ENTREGA, { campo: 'entrega' });

      const lineas = await prepararLineas(dto.lineas, fiscales, { conDescuentos: true });
      const calculo = calcularImportes(lineas, montoACentavos(dto.totalEnvio), fiscales);

      const receptor = dto.receptor;
      const estadoFacturacion =
        dto.estadoFacturacion ?? proponerFacturacion(calculo.totalNeto, receptor?.cuit ?? null, fiscales);
      // Una venta que se factura por un importe que exige identificar al comprador lleva su CUIT o su documento
      if (
        estadoFacturacion !== EstadoFacturacion.SIN_FACTURAR &&
        calculo.totalNeto >= fiscales.montoIdentificacionConsumidorFinal &&
        !receptor?.cuit &&
        !receptor?.numeroDocumento
      ) {
        throw new ApiError(ERRORES.RECEPTOR_SIN_IDENTIFICAR, { campo: 'receptor.numeroDocumento' });
      }

      // RNS-VENTA-06: en mostrador y en redes sociales el vendedor es obligatorio y no hay cliente
      const venta = await crearVenta({ lineas, calculo, canal, medioPago, estadoFacturacion, receptor, entrega: dto.entrega });
      // RNS-CUO-01, RNS-CUO-02 y RNS-CUO-06: venta de contado, una única cuota por el total con vencimiento el día de la venta
      em().create(Cuota, {
        venta,
        numeroCuota: 1,
        importe: calculo.totalNeto,
        fechaVencimiento: diaEnArgentina(venta.fechaVenta),
      });
      await em().flush();

      await cobrar(venta);
      return venta.id;
    });
    return ventasService.obtener(id);
  },

  /**
   * Cancela una venta (RNS-VENTA-05 y RNS-VENTA-16). Pendiente, no tiene movimientos que reversar. Completada o, sin
   * pedido, entregada: reversa sus movimientos de stock (RNS-VMO-04) y deja sus líneas canceladas. Avisa a los módulos
   * que reaccionan a la cancelación (nota de crédito, pedido), que pueden impedirla, y reintegra el cobro hecho por el
   * procesador de pagos. Cancelar una venta ya cobrada requiere `ventas:cancelar`; una pendiente, también la cancela
   * quien registra ventas.
   */
  async cancelar(id: number, permisos: { cancelaVentasCobradas: boolean }): Promise<Venta> {
    await em().transactional(async () => {
      const venta = await bloquear(id);
      rechazarSiEsDeLaTienda(venta);
      if (!ESTADOS_CANCELABLES.includes(venta.estado)) throw new ApiError(ERRORES.NO_CANCELABLE);
      const cobrada = venta.estado !== EstadoVenta.PENDIENTE;
      if (cobrada && !permisos.cancelaVentasCobradas) throw new ApiError(ERRORES_GENERALES.SIN_PERMISO);
      // RNS-VENTA-16: la venta entregada solo se cancela si no tiene pedido (RNS-CAN-01)
      if (venta.estado === EstadoVenta.ENTREGADA && llevaPedido(venta)) {
        throw new ApiError(ERRORES.PEDIDO_ENTREGADO);
      }
      if ((await reintegrosDeVenta(venta)).pendiente) throw new ApiError(ERRORES.REINTEGRO_PENDIENTE);

      await anular(venta);
      await reintegrarCobro(venta);
    });
    return ventasService.obtener(id);
  },

  /**
   * Reemplaza los datos del receptor de una venta. Lo usa comprobantes al facturar, a pedido del cliente, una venta
   * registrada sin sus datos (decisiones de implementación, VENTA).
   */
  async definirReceptor(venta: Venta, receptor: ReceptorDto): Promise<void> {
    venta.cuitReceptor = receptor.cuit;
    venta.razonSocialReceptor = receptor.razonSocial;
    venta.condicionIvaReceptor = receptor.condicionIva;
    venta.tipoDocumentoReceptor = receptor.tipoDocumento;
    venta.numeroDocumentoReceptor = receptor.numeroDocumento;
    venta.domicilioReceptor = receptor.domicilio;
    await em().flush();
  },

  /**
   * Deja ENTREGADA una venta COMPLETADA (RNS-VENTA-05). Lo usa pedidos al registrar la entrega de su pedido
   * (RNS-ENV-16), en la misma transacción, y la tienda online al registrar el retiro en el local de una compra.
   */
  async marcarEntregada(venta: Venta): Promise<void> {
    if (venta.estado !== EstadoVenta.COMPLETADA) {
      throw new Error(`La venta ${venta.id} no está completada y no puede entregarse (RNS-VENTA-05).`);
    }
    venta.estado = EstadoVenta.ENTREGADA;
    await em().flush();
  },

  /** Deja la venta facturada. Lo usa comprobantes al emitir su factura. */
  async marcarFacturada(venta: Venta): Promise<void> {
    venta.estadoFacturacion = EstadoFacturacion.FACTURADA;
    venta.motivoRechazoFactura = null;
    await em().flush();
  },

  /**
   * Devuelve a PENDIENTE_FACTURACION una venta cuya factura se anuló antes de que ARCA la autorizara (decisiones de
   * implementación, COMPROBANTE). Lo usa comprobantes al anularla.
   */
  async marcarPendienteDeFacturacion(venta: Venta): Promise<void> {
    venta.estadoFacturacion = EstadoFacturacion.PENDIENTE_FACTURACION;
    await em().flush();
  },

  /**
   * Guarda el motivo con el que ARCA rechazó la factura de la venta al emitirla, y la deja PENDIENTE_FACTURACION
   * (decisiones de implementación, VENTA). Lo usa comprobantes después de revertir la emisión, en una transacción propia.
   */
  async registrarRechazoDeFactura(ventaId: number, motivo: string): Promise<void> {
    const venta = await em().findOneOrFail(Venta, { id: ventaId });
    venta.estadoFacturacion = EstadoFacturacion.PENDIENTE_FACTURACION;
    venta.motivoRechazoFactura = motivo.slice(0, LARGO_DEL_MOTIVO_DE_RECHAZO);
    await em().flush();
  },

  /**
   * Consulta al procesador de pagos el cobro de una venta pendiente. Aprobado, la venta se completa (RNS-MPG-01); si
   * sigue en proceso, queda como está; rechazado, la venta sigue pendiente sin cobro y responde `VENTA_COBRO_RECHAZADO`
   * (CUU1.2, camino 2.a).
   */
  async confirmarCobro(id: number): Promise<Venta> {
    const estado = await em().transactional(async () => {
      const venta = await bloquear(id);
      rechazarSiEsDeLaTienda(venta);
      const { cuota, referencia } = cobroEnProceso(venta);

      const cobro = await pagosService.consultarEstado(referencia);
      if (!cobro || cobro.estado === EstadoCobro.RECHAZADO) {
        // La venta sigue pendiente y sin cobro: admite otro medio de pago o la cancelación
        quitarCobro(cuota);
        return EstadoCobro.RECHAZADO;
      }
      if (cobro.estado === EstadoCobro.APROBADO) {
        quitarCodigoQr(cuota);
        await completar(venta);
      }
      return cobro.estado;
    });
    if (estado === EstadoCobro.RECHAZADO) throw new ApiError(ERRORES.COBRO_RECHAZADO);
    return ventasService.obtener(id);
  },

  /**
   * Cancela en el procesador de pagos el cobro en proceso de una venta pendiente, que sigue pendiente y sin cobro: admite
   * otro medio de pago o su cancelación. Si el comprador ya pagó, el cobro no se cancela y responde
   * `VENTA_COBRO_APROBADO`: se confirma, y la venta se completa.
   */
  async cancelarCobro(id: number): Promise<Venta> {
    await em().transactional(async () => {
      const venta = await bloquear(id);
      rechazarSiEsDeLaTienda(venta);
      const { cuota, referencia } = cobroEnProceso(venta);
      if (!(await pagosService.cancelarCobro(referencia))) {
        const cobro = await pagosService.consultarEstado(referencia);
        if (cobro?.estado === EstadoCobro.APROBADO) throw new ApiError(ERRORES.COBRO_APROBADO);
        if (cobro?.estado === EstadoCobro.PENDIENTE) throw new ApiError(ERRORES.COBRO_EN_PROCESO);
      }
      quitarCobro(cuota);
    });
    return ventasService.obtener(id);
  },

  /**
   * Reemplaza el medio de pago de una venta pendiente sin cobro en proceso, porque se rechazó, venció o se canceló
   * (RNS-VENTA-03; CUU1.2, camino 2.a), y la cobra con el nuevo medio.
   */
  async cambiarMedioPago(id: number, dto: CambioMedioPagoDto): Promise<Venta> {
    await em().transactional(async () => {
      const venta = await bloquear(id);
      rechazarSiEsDeLaTienda(venta);
      if (venta.estado !== EstadoVenta.PENDIENTE) throw new ApiError(ERRORES.ESTADO_INVALIDO);
      if (venta.cuotas.getItems().some((cuota) => cuota.referenciaPagoExterna)) {
        throw new ApiError(ERRORES.COBRO_EN_PROCESO);
      }
      venta.medioPago = await em().findOneOrFail(MedioPago, { nombre: dto.medioPago });
      await cobrar(venta);
    });
    return ventasService.obtener(id);
  },
};
