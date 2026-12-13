import { type FilterQuery, LockMode } from '@mikro-orm/mysql';
import { contextoSesion } from '../../shared/auth/contexto-sesion';
import { em } from '../../shared/db/orm';
import { diaEnArgentina } from '../../shared/fecha';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { escaparLike, paginar } from '../../shared/http/paginacion';
import { comprobantesService } from '../comprobantes/comprobantes.service';
import { pagosService } from '../pagos/pagos.service';
import { Pedido } from '../pedidos/pedido.entity';
import { politicaDevolucionService } from '../politica-devolucion/politica-devolucion.service';
import { TipoMovimientoStock } from '../stock/movimiento-stock.entity';
import { stockService } from '../stock/stock.service';
import { Usuario } from '../usuarios/usuario.entity';
import { saldoDeCuota } from '../ventas/cuota.entity';
import { type LineaVenta } from '../ventas/linea-venta.entity';
import { EstadoFacturacion, EstadoVenta, Venta } from '../ventas/venta.entity';
import { ivaDe } from '../ventas/ventas.calculo';
import { bloquear as bloquearVenta, ventasService } from '../ventas/ventas.service';
import {
  Devolucion,
  ESTADOS_RECHAZADOS,
  EstadoDevolucion,
  MOTIVOS_IMPUTABLES,
  MetodoDevolucion,
  numeroDeDevolucion,
} from './devolucion.entity';
import { ERRORES } from './devoluciones.errors';
import type {
  DevolucionPaginaDto,
  EvaluacionDto,
  RecepcionDto,
  RechazoRecepcionDto,
  ReintegroDto,
  SolicitudDto,
  VentaDevolviblePaginaDto,
} from './devoluciones.schemas';
import { Evaluacion } from './evaluacion.entity';

const DIA_EN_MS = 24 * 60 * 60 * 1000;

const POBLAR = [
  'lineaVenta.venta.canal',
  'lineaVenta.venta.medioPago',
  'lineaVenta.venta.clienteMayorista',
  'lineaVenta.venta.cuotas',
  'lineaVenta.venta.lineas',
  'lineaVenta.variante.producto',
  'evaluacion.usuario',
  'comprobante',
] as const;

/** Estados desde los que una venta admite una solicitud (RNS-DEV-11). */
const VENTAS_DEVOLVIBLES: readonly EstadoVenta[] = [EstadoVenta.ENTREGADA, EstadoVenta.DEVOLUCION_PARCIAL];

/** Una devolución rechazada no cuenta para el tope de la línea ni para el envío reembolsado. */
const vigente = (d: Devolucion) => !ESTADOS_RECHAZADOS.includes(d.estado);

/** Si los precios de la venta contenían el IVA: entonces el total no lo suma (decisiones de implementación, VENTA). */
function preciosIncluyenIva(venta: Venta): boolean {
  return venta.totalNeto === venta.totalBruto - venta.totalDescuentos + venta.totalEnvio;
}

/** Lo que pagó el cliente por la línea, con su IVA cuando no estaba incluido en el precio, en centavos (RNS-DEV-05). */
function pagadoPorLinea(linea: LineaVenta): number {
  const venta = linea.venta;
  return preciosIncluyenIva(venta) ? linea.subtotal : linea.subtotal + ivaDe(linea.subtotal, linea.alicuotaIva, false);
}

/** Día de la entrega: el del pedido o, sin pedido, el de la venta, en Argentina (decisiones de implementación). */
async function diaDeEntrega(venta: Venta): Promise<string> {
  const pedido = await em().findOne(Pedido, { venta });
  return diaEnArgentina(pedido?.fechaEntrega ?? venta.fechaVenta);
}

/** Referencia del cobro hecho por el procesador de pagos, si la venta se cobró así. */
function cobroDelProcesador(venta: Venta): string | null {
  if (!venta.medioPago.requiereProcesamiento) return null;
  return venta.cuotas.getItems().find((cuota) => cuota.referenciaPagoExterna)?.referenciaPagoExterna ?? null;
}

/** Método inicial (decisiones de implementación, DEVOLUCIÓN): por el procesador si la venta se cobró así. */
function metodoInicial(venta: Venta): MetodoDevolucion {
  return cobroDelProcesador(venta) ? MetodoDevolucion.REINTEGRO_PROCESADOR : MetodoDevolucion.DINERO_EFECTIVO;
}

/** Devoluciones de las líneas indicadas, con sus estados actuales. */
async function devolucionesDe(lineas: LineaVenta[]): Promise<Devolucion[]> {
  if (lineas.length === 0) return [];
  return em().find(Devolucion, { lineaVenta: { $in: lineas } }, { refresh: true });
}

/** Línea de una venta con lo que queda por devolver (RNS-DEV-01 y 03). */
export interface LineaDevolvible {
  linea: LineaVenta;
  /** Cantidad de las devoluciones que no se rechazaron. */
  solicitada: number;
  devolvible: number;
}

/** Venta con lo que hace falta para cargar una solicitud. */
export interface VentaParaDevolver {
  venta: Venta;
  entrega: string;
  diasDesdeEntrega: number;
  diasSinMotivo: number;
  metodoInicial: MetodoDevolucion;
  lineas: LineaDevolvible[];
}

async function lineasDevolvibles(venta: Venta): Promise<LineaDevolvible[]> {
  const lineas = venta.lineas.getItems();
  const devoluciones = await devolucionesDe(lineas);
  return lineas.map((linea) => {
    const solicitada = devoluciones
      .filter((d) => d.lineaVenta.id === linea.id && vigente(d))
      .reduce((total, d) => total + d.cantidadDevuelta, 0);
    return { linea, solicitada, devolvible: Math.max(linea.cantidad - solicitada, 0) };
  });
}

/** Busca la devolución bloqueada, con su venta bloqueada antes, en el mismo orden que el resto de la venta. */
async function bloquear(id: number): Promise<Devolucion> {
  const previa = await em().findOneOrFail(Devolucion, { id }, { populate: ['lineaVenta'] });
  await bloquearVenta(previa.lineaVenta.venta.id);
  const devolucion = await em().findOneOrFail(
    Devolucion,
    { id },
    { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
  );
  await em().populate(devolucion, [...POBLAR], { refresh: true });
  return devolucion;
}

/** Ejecuta un cambio sobre la devolución bloqueada, en una transacción, y devuelve su detalle actualizado. */
async function cambiar(id: number, cambio: (devolucion: Devolucion) => Promise<void> | void): Promise<Devolucion> {
  await em().transactional(async () => {
    const devolucion = await bloquear(id);
    await cambio(devolucion);
    await em().flush();
  });
  return devolucionesService.obtener(id);
}

/** Interpreta la búsqueda: un número de devolución («D-12»), uno de venta («V-412») o un producto o SKU. */
function whereDeBusqueda(q: string): FilterQuery<Devolucion> {
  const devolucion = /^d-?0*(\d+)$/i.exec(q);
  if (devolucion) return { id: Number(devolucion[1]) };
  const venta = /^v-?0*(\d+)$/i.exec(q);
  if (venta) return { lineaVenta: { venta: Number(venta[1]) } };
  const patron = `%${escaparLike(q)}%`;
  return {
    $or: [
      { lineaVenta: { variante: { codigoSku: { $like: patron } } } },
      { lineaVenta: { variante: { producto: { nombre: { $like: patron } } } } },
    ],
  };
}

/**
 * Devoluciones (CUU10.1 a 10.4; decisiones de implementación, DEVOLUCIÓN y EVALUACION): solicitud, evaluación,
 * recepción de la mercadería y reintegro con su nota de crédito. Cambia el stock, la venta y los comprobantes a
 * través de sus servicios.
 */
export const devolucionesService = {
  listar(query: DevolucionPaginaDto) {
    const where: FilterQuery<Devolucion>[] = [];
    if (query.estado !== undefined) where.push({ estado: query.estado });
    if (query.motivo !== undefined) where.push({ motivo: query.motivo });
    if (query.ventaId !== undefined) where.push({ lineaVenta: { venta: query.ventaId } });
    if (query.q) where.push(whereDeBusqueda(query.q));
    return paginar(
      em(),
      Devolucion,
      { ...query, q: undefined },
      {
        where: { $and: where },
        populate: ['lineaVenta.venta', 'lineaVenta.variante.producto'],
      },
    );
  },

  obtener(id: number) {
    return buscarOFallar(Devolucion, id, { populate: [...POBLAR] });
  },

  /** Ventas que admiten una solicitud (RNS-DEV-11), para el selector. Busca por número de venta o cliente. */
  ventasDevolvibles(query: VentaDevolviblePaginaDto) {
    const where: FilterQuery<Venta>[] = [{ estado: { $in: [...VENTAS_DEVOLVIBLES] } }];
    if (query.q) {
      const numero = /^v?-?0*(\d+)$/i.exec(query.q);
      const patron = `%${escaparLike(query.q)}%`;
      where.push({
        $or: [
          ...(numero ? [{ id: Number(numero[1]) }] : []),
          { razonSocialReceptor: { $like: patron } },
          { nombreDestinatario: { $like: patron } },
          { clienteMayorista: { razonSocial: { $like: patron } } },
        ],
      });
    }
    return paginar(
      em(),
      Venta,
      { ...query, q: undefined },
      {
        where: { $and: where },
        populate: ['canal', 'clienteMayorista'],
      },
    );
  },

  /** Venta con sus líneas y lo que queda por devolver de cada una, para cargar la solicitud (CUU10.1). */
  async paraDevolver(ventaId: number, ahora = new Date()): Promise<VentaParaDevolver> {
    const venta = await buscarOFallar(Venta, ventaId, {
      populate: ['canal', 'medioPago', 'clienteMayorista', 'cuotas', 'lineas.variante.producto'],
    });
    if (!VENTAS_DEVOLVIBLES.includes(venta.estado)) throw new ApiError(ERRORES.VENTA_NO_ENTREGADA);
    const entrega = await diaDeEntrega(venta);
    const politica = await politicaDevolucionService.obtener();
    return {
      venta,
      entrega,
      diasDesdeEntrega: (Date.parse(diaEnArgentina(ahora)) - Date.parse(entrega)) / DIA_EN_MS,
      diasSinMotivo: politica.diasHastaSinMotivo,
      metodoInicial: metodoInicial(venta),
      lineas: await lineasDevolvibles(venta),
    };
  },

  /**
   * Registra la solicitud (CUU10.1): una devolución por línea, que pasa a PENDIENTE_APROBACION en el mismo acto. Valida
   * la venta (RNS-DEV-11), el tope de cada línea (RNS-DEV-01 y 03) y el plazo de su motivo (RNS-DEV-07). El importe es
   * lo pagado por las unidades devueltas; la devolución que completa la línea lleva el resto (RNS-DEV-05).
   */
  async solicitar(dto: SolicitudDto, ahora = new Date()): Promise<Devolucion[]> {
    const ids = await em().transactional(async () => {
      const venta = await bloquearVenta(dto.ventaId);
      if (!VENTAS_DEVOLVIBLES.includes(venta.estado)) throw new ApiError(ERRORES.VENTA_NO_ENTREGADA);
      const devolvibles = await lineasDevolvibles(venta);
      const devoluciones = await devolucionesDe(venta.lineas.getItems());
      const politica = await politicaDevolucionService.obtener();
      const desdeEntrega = (Date.parse(diaEnArgentina(ahora)) - Date.parse(await diaDeEntrega(venta))) / DIA_EN_MS;
      const metodo = metodoInicial(venta);

      const creadas = dto.lineas.map((pedida, indice) => {
        const devolvible = devolvibles.find((d) => d.linea.id === pedida.lineaVentaId);
        if (!devolvible) throw new ApiError(ERRORES.LINEA_AJENA, { campo: `lineas.${indice}.lineaVentaId` });
        if (pedida.cantidad > devolvible.devolvible) {
          throw new ApiError(ERRORES.CANTIDAD_EXCEDIDA, { campo: `lineas.${indice}.cantidad` });
        }
        // RNS-DEV-07: los motivos imputables al negocio no tienen plazo
        if (!MOTIVOS_IMPUTABLES.includes(pedida.motivo) && desdeEntrega > politica.diasHastaSinMotivo) {
          throw new ApiError(ERRORES.FUERA_DE_PLAZO, { campo: `lineas.${indice}.motivo` });
        }
        const linea = devolvible.linea;
        const pagado = pagadoPorLinea(linea);
        const importe =
          pedida.cantidad === devolvible.devolvible
            ? pagado -
              devoluciones
                .filter((d) => d.lineaVenta.id === linea.id && vigente(d))
                .reduce((total, d) => total + d.importeReembolso, 0)
            : Math.round((pagado * pedida.cantidad) / linea.cantidad);
        return em().create(Devolucion, {
          lineaVenta: linea,
          cantidadDevuelta: pedida.cantidad,
          importeReembolso: importe,
          precioUnitarioReembolso: Math.round(importe / pedida.cantidad),
          motivo: pedida.motivo,
          fechaDevolucion: ahora,
          metodoDevolucion: metodo,
          // Toda solicitud se deriva a evaluación (CUU10.4): pasa de SOLICITADA a PENDIENTE_APROBACION en el acto
          estado: EstadoDevolucion.PENDIENTE_APROBACION,
        });
      });
      await em().flush();
      return creadas.map((d) => d.id);
    });
    return em().find(Devolucion, { id: { $in: ids } }, { populate: [...POBLAR], orderBy: { id: 'asc' } });
  },

  /**
   * Evaluación (CUU10.4; RNS-EVAL-01 a 05): aprueba o rechaza una devolución pendiente. El reembolso del envío se
   * propone por un motivo imputable al negocio y reintegra lo que queda sin reembolsar del envío (RNS-DEV-09).
   */
  evaluar(id: number, dto: EvaluacionDto): Promise<Devolucion> {
    return cambiar(id, async (devolucion) => {
      if (devolucion.estado !== EstadoDevolucion.PENDIENTE_APROBACION) throw new ApiError(ERRORES.NO_EVALUABLE);
      const venta = devolucion.lineaVenta.venta;
      const aprobada = dto.devolucionAprobada;
      const reembolsa =
        aprobada && venta.totalEnvio > 0 && (dto.reembolsaEnvio ?? MOTIVOS_IMPUTABLES.includes(devolucion.motivo));

      if (reembolsa) {
        const otras = await devolucionesDe(venta.lineas.getItems());
        const reembolsado = otras
          .filter((d) => d.id !== devolucion.id && vigente(d))
          .reduce((total, d) => total + d.importeEnvioReembolsado, 0);
        devolucion.importeEnvioReembolsado = Math.max(venta.totalEnvio - reembolsado, 0);
      }
      em().create(Evaluacion, {
        devolucion,
        usuario: em().getReference(Usuario, contextoSesion.usuarioId()!),
        devolucionAprobada: aprobada,
        reembolsaEnvio: reembolsa,
        observaciones: dto.observaciones,
      });
      devolucion.estado = aprobada ? EstadoDevolucion.APROBADA : EstadoDevolucion.RECHAZADA;
    });
  },

  /**
   * Recepción de la mercadería (CUU10.2): la devolución pasa a RECIBIDA y entra al stock con un movimiento DEVOLUCIÓN
   * (RNS-VMO-02). Si no es apta para la venta, sale además como PÉRDIDA, con las observaciones como motivo.
   */
  recibir(id: number, dto: RecepcionDto): Promise<Devolucion> {
    return cambiar(id, async (devolucion) => {
      if (devolucion.estado !== EstadoDevolucion.APROBADA) throw new ApiError(ERRORES.NO_RECIBIBLE);
      const variante = devolucion.lineaVenta.variante;
      const numero = numeroDeDevolucion(devolucion.id);
      await stockService.registrarMovimiento({
        variante,
        tipo: TipoMovimientoStock.DEVOLUCION,
        cantidad: devolucion.cantidadDevuelta,
        motivo: `Devolución ${numero}`,
      });
      if (!dto.aptoReingreso) {
        await stockService.registrarMovimiento({
          variante,
          tipo: TipoMovimientoStock.PERDIDA,
          cantidad: -devolucion.cantidadDevuelta,
          motivo: `Devolución ${numero}. ${dto.observaciones}`.slice(0, 255),
        });
      }
      devolucion.aptoReingreso = dto.aptoReingreso;
      devolucion.observacionesRecepcion = dto.observaciones;
      devolucion.estado = EstadoDevolucion.RECIBIDA;
    });
  },

  /**
   * Rechazo en la recepción (CUU10.2, camino 1.a): la mercadería llegó dañada por una causa no imputable a fábrica. No
   * hay movimiento de stock ni reintegro (RNS-DEV-08), y deja de reembolsar el envío.
   */
  rechazarEnRecepcion(id: number, dto: RechazoRecepcionDto): Promise<Devolucion> {
    return cambiar(id, (devolucion) => {
      if (devolucion.estado !== EstadoDevolucion.APROBADA) throw new ApiError(ERRORES.NO_RECIBIBLE);
      devolucion.observacionesRecepcion = dto.observaciones;
      devolucion.importeEnvioReembolsado = 0;
      devolucion.estado = EstadoDevolucion.RECHAZADA_EN_RECEPCION;
    });
  },

  /**
   * Reintegro (CUU10.3): con la devolución RECIBIDA y la venta facturada o sin factura pendiente, imputa primero el
   * importe a las cuotas pendientes de la venta, emite la nota de crédito (RNS-DEV-10), actualiza la línea y la venta
   * (RNS-VENTA-05) y reintegra el resto por el método elegido. El reintegro por el procesador es lo último, porque no se
   * revierte con la transacción; si el procesador lo rechaza, la devolución sigue RECIBIDA (CUU10.3, camino 2.a).
   */
  procesar(id: number, dto: ReintegroDto): Promise<Devolucion> {
    return cambiar(id, async (devolucion) => {
      if (devolucion.estado !== EstadoDevolucion.RECIBIDA) throw new ApiError(ERRORES.NO_PROCESABLE);
      const linea = devolucion.lineaVenta;
      const venta = linea.venta;
      if (venta.estadoFacturacion === EstadoFacturacion.PENDIENTE_FACTURACION) {
        throw new ApiError(ERRORES.VENTA_PENDIENTE_FACTURACION);
      }
      const cobro = cobroDelProcesador(venta);
      if (dto.metodoDevolucion === MetodoDevolucion.REINTEGRO_PROCESADOR && !cobro) {
        throw new ApiError(ERRORES.METODO_NO_DISPONIBLE, { campo: 'metodoDevolucion' });
      }

      const numero = numeroDeDevolucion(devolucion.id);
      const total = devolucion.importeReembolso + devolucion.importeEnvioReembolsado;
      devolucion.importeImputadoCuotas = await ventasService.imputarACuotas(venta, total, `Devolución ${numero}`);
      const nota = await comprobantesService.emitirNotaDeCredito(venta.id, total);

      devolucion.comprobante = nota;
      devolucion.metodoDevolucion = dto.metodoDevolucion;
      devolucion.referenciaReintegro = dto.referencia;
      devolucion.fechaProcesamiento = new Date();
      devolucion.estado = EstadoDevolucion.PROCESADA;
      await em().flush();

      const procesadas = (await devolucionesDe([linea]))
        .filter((d) => d.estado === EstadoDevolucion.PROCESADA)
        .reduce((suma, d) => suma + d.cantidadDevuelta, 0);
      await ventasService.registrarDevolucion(linea, procesadas);

      const enDinero = total - devolucion.importeImputadoCuotas;
      if (dto.metodoDevolucion === MetodoDevolucion.REINTEGRO_PROCESADOR && enDinero > 0) {
        const reintegro = await pagosService.reintegrar(cobro!, enDinero);
        if (!reintegro) throw new ApiError(ERRORES.REINTEGRO_RECHAZADO);
        devolucion.referenciaReintegro = reintegro.referencia;
      }
    });
  },

  /**
   * Emite de nuevo la nota de crédito de una devolución procesada cuya nota se anuló antes de que ARCA la autorizara
   * (decisiones de implementación, COMPROBANTE).
   */
  emitirNota(id: number): Promise<Devolucion> {
    return cambiar(id, async (devolucion) => {
      if (devolucion.estado !== EstadoDevolucion.PROCESADA || devolucion.comprobante) {
        throw new ApiError(ERRORES.SIN_NOTA_PENDIENTE);
      }
      const total = devolucion.importeReembolso + devolucion.importeEnvioReembolsado;
      devolucion.comprobante = await comprobantesService.emitirNotaDeCredito(devolucion.lineaVenta.venta.id, total);
    });
  },

  /**
   * Impide cancelar una venta con devoluciones en curso, que todavía no se rechazaron ni se procesaron: la cancelación
   * reintegraría lo mismo que ellas (decisiones de implementación, DEVOLUCIÓN). Se ejecuta en la transacción de la venta.
   */
  async impedirCancelacionConDevoluciones(ventaId: number): Promise<void> {
    const enCurso = await em().count(Devolucion, {
      lineaVenta: { venta: ventaId },
      estado: { $nin: [...ESTADOS_RECHAZADOS, EstadoDevolucion.PROCESADA] },
    });
    if (enCurso > 0) throw new ApiError(ERRORES.VENTA_CON_DEVOLUCIONES);
  },
};

/** Saldo de las cuotas pendientes de la venta, en centavos: lo que una devolución imputaría antes de reintegrar. */
export function saldoPendienteDe(venta: Venta): number {
  return venta.cuotas.isInitialized()
    ? venta.cuotas.getItems().reduce((total, cuota) => total + saldoDeCuota(cuota), 0)
    : 0;
}
